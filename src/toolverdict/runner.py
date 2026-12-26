"""Ask the models and record what they would call. Nothing here can reach an MCP server."""

import json
import os
import time

import httpx2

from . import fake, store

ATTEMPTS = 3
LONGEST_WAIT = 120  # seconds; above this, stop and let the user resume later
RETRYABLE = {408, 409, 425, 429, 500, 502, 503, 504}


class StopModel(Exception):
    """This model cannot go on now. Everything already answered is saved."""


def schedule(exp, group):
    """Same task in A and B back to back, alternating which one goes first."""
    tasks = [t for t in exp.tasks if t.group == group]
    for repetition in range(1, exp.config.repetitions + 1):
        for i, task in enumerate(tasks):
            for version in "AB" if (i + repetition) % 2 else "BA":
                yield task, version, repetition


def pending(db, exp, model, group):
    calls = store.load_calls(db, exp.id, model)
    done = {(c["task_id"], c["version"], c["repetition"]) for c in calls if c["status"] == "answer"}
    return [s for s in schedule(exp, group) if (s[0].id, s[1], s[2]) not in done]


def build_request(exp, model, task, version, repetition) -> dict:
    return {
        "model": model.id,
        "messages": [
            {"role": "system", "content": exp.config.system_prompt},
            {"role": "user", "content": task.prompt},
        ],
        "tools": [{"type": "function", "function": t} for t in exp.tools[version]],
        "temperature": exp.config.temperature,
        "seed": repetition,  # same seed in A and B
        "max_completion_tokens": exp.config.max_output_tokens,
    }


def estimate_tokens(request: dict) -> int:
    # shortcut: 3 characters per token, on the high side; use a tokenizer if limits get tight
    return len(json.dumps(request, ensure_ascii=False)) // 3


def check_model(exp, model) -> None:
    if model.api_key_env and not os.environ.get(model.api_key_env):
        raise ValueError(f"{model.id}: variable {model.api_key_env} is empty (see .env.example)")
    for task in exp.tasks:
        for version in "AB":
            size = estimate_tokens(build_request(exp, model, task, version, 1))
            if size + exp.config.max_output_tokens > model.context_tokens:
                raise ValueError(
                    f"{model.id}: task {task.id} in version {version} may exceed the context"
                    f" (~{size} + {exp.config.max_output_tokens} for output > {model.context_tokens})"
                )


def limit_wait(db, model, tokens) -> float:
    """Seconds until one more call fits the configured limits."""
    now, wait = time.time(), 0.0
    for window, max_requests, max_tokens in (
        (60, model.requests_per_minute, model.tokens_per_minute),
        (86400, model.requests_per_day, model.tokens_per_day),
    ):
        used = store.usage_since(db, model, now - window)
        while used and (
            (max_requests and len(used) >= max_requests)
            or (max_tokens and sum(t for _, t in used) + tokens > max_tokens)
        ):
            wait = max(wait, used.pop(0)[0] + window - now)
    return wait


def pause(seconds: float, why: str) -> None:
    if seconds > LONGEST_WAIT:
        raise StopModel(f"{why}; try again in {seconds / 3600:.1f} h")
    time.sleep(seconds)


def classify(response) -> str:
    """'answer' = the model spoke, even if badly. 'error' = the provider failed. 'fatal' = config."""
    try:
        body = response.json()
    except ValueError:
        body = None
    if response.status_code == 200:
        return "answer" if isinstance(body, dict) and body.get("choices") else "error"
    error = body.get("error") if isinstance(body, dict) else None
    # Groq rejects a malformed tool call with a 400. The model wrote it, so it is a wrong answer;
    # retrying would hide a description that makes models fail.
    if isinstance(error, dict) and error.get("code") == "tool_use_failed":
        return "answer"
    return "error" if response.status_code in RETRYABLE else "fatal"


def retry_after(response, attempt) -> float:
    try:
        return float(response.headers["retry-after"])
    except (KeyError, ValueError):
        return 2.0**attempt


def ask(db, client, exp, model, key, task, version, repetition) -> bool:
    """One scheduled call, retried on provider failure. True if the model answered."""
    request = build_request(exp, model, task, version, repetition)
    for attempt in range(1, ATTEMPTS + 1):
        pause(limit_wait(db, model, estimate_tokens(request)), "usage limit reached")
        started, clock, response = time.time(), time.perf_counter(), None
        try:
            response = client.post("chat/completions", json=request)
            status, text = classify(response), response.text
        except httpx2.TransportError as e:
            status, text = "error", f"{type(e).__name__}: {e}"
        usage = (response.json().get("usage") if status == "answer" else None) or {}
        store.save_call(
            db,
            experiment_id=exp.id,
            base_url=model.base_url,
            model=model.id,
            task_id=task.id,
            version=version,
            repetition=repetition,
            status="answer" if status == "answer" else "error",
            started_at=started,
            seconds=time.perf_counter() - clock,
            input_tokens=usage.get("prompt_tokens"),
            output_tokens=usage.get("completion_tokens"),
            request=json.dumps(request, ensure_ascii=False),
            # A provider may echo the key in an error message.
            response=text.replace(key, "[key]") if key else text,
        )
        if status == "answer":
            return True
        if status == "fatal":
            detail = text.replace(key, "[key]") if key else text
            raise StopModel(f"the provider refused (HTTP {response.status_code}): {detail[:300]}")
        if attempt < ATTEMPTS:
            wait = 2.0**attempt if response is None else retry_after(response, attempt)
            pause(wait, "the provider asked to wait")
    return False


def record_digest(db, client, exp, model) -> None:
    """Save which weights an Ollama model name points to. Other local servers have no such list."""
    try:
        found = client.get(httpx2.URL(model.base_url).join("/api/tags"), timeout=10).json()["models"]
        entry = next(m for m in found if m["name"] == model.id)
        store.save_digest(db, exp, model, entry["digest"], json.dumps(entry))
    except (httpx2.HTTPError, ValueError, LookupError, TypeError, StopIteration):
        print(f"{model.id}: exact version not recorded (is it an Ollama model?)")


def run_model(db, exp, model, group, progress) -> None:
    key = os.environ.get(model.api_key_env, "") if model.api_key_env else ""
    simulated = model.base_url == "fake"
    todo, failures = pending(db, exp, model, group), 0
    with httpx2.Client(
        base_url="http://fake/" if simulated else model.base_url.rstrip("/") + "/",
        headers={"Authorization": f"Bearer {key}"} if key else {},
        timeout=300,  # a local model may need minutes to load
        transport=httpx2.MockTransport(fake.respond) if simulated else None,
    ) as client:
        if not simulated and not model.api_key_env:
            record_digest(db, client, exp, model)
        for i, (task, version, repetition) in enumerate(todo, 1):
            progress(i, len(todo))
            answered = ask(db, client, exp, model, key, task, version, repetition)
            failures = 0 if answered else failures + 1
            if failures == 3:
                raise StopModel("three calls in a row failed at the provider")
