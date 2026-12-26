"""Grade the raw answers and decide: improved, worse or inconclusive."""

import json
import random
from collections import Counter
from statistics import mean, median

from . import store

MIN_TASKS = 40  # below this the bootstrap interval is too narrow (see docs/decisions.md)
RESAMPLES = 10_000
SEED = 42


def read_calls(response: str) -> list[tuple[str, dict | None]] | None:
    """The (tool, args) pairs the model asked for. None = malformed or cut-off answer."""
    body = json.loads(response)
    if "choices" not in body or body["choices"][0].get("finish_reason") == "length":
        return None
    calls = []
    for call in body["choices"][0]["message"].get("tool_calls") or []:
        try:
            args = json.loads(call["function"]["arguments"] or "{}")
        except (ValueError, TypeError):
            args = None
        calls.append((call["function"]["name"], args if isinstance(args, dict) else None))
    return calls


def same(a, b) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        return a.strip().casefold() == b.strip().casefold()
    return a == b


def grade(task, response: str) -> dict:
    calls = read_calls(response)
    if calls is None:
        return {"tool": False, "args": False, "extra": 0, "invalid": True, "calls": "invalid"}
    alternatives = [[]] if task.accept == "none" else task.accept
    names = Counter(name for name, _ in calls)
    matching = [alt for alt in alternatives if {c.tool for c in alt} == set(names)]
    return {
        "tool": bool(matching),
        "args": any(
            all(
                any(
                    name == want.tool
                    and args is not None
                    and all(k in args and same(args[k], v) for k, v in want.args.items())
                    for name, args in calls
                )
                for want in alt
            )
            for alt in matching
        ),
        "extra": min((names - Counter(c.tool for c in alt)).total() for alt in alternatives),
        "invalid": False,
        "calls": " + ".join(sorted(names.elements())) or "none",
    }


def interval(diffs: list[float]) -> tuple[float, float]:
    """95% percentile bootstrap of the mean, resampling tasks."""
    rng, n = random.Random(SEED), len(diffs)
    # Rounding keeps 1/3 - 1/3 at zero instead of 1e-17, which could flip a verdict.
    means = sorted(round(sum(rng.choices(diffs, k=n)) / n, 9) for _ in range(RESAMPLES))
    return means[int(RESAMPLES * 0.025)], means[int(RESAMPLES * 0.975) - 1]


def decide(diffs: list[float], total_tasks: int) -> dict:
    """diffs: one B - A difference per complete test task."""
    low, high = interval(diffs) if diffs else (None, None)
    reason = None
    if len(diffs) < total_tasks:
        reason = f"missing data in {total_tasks - len(diffs)} of {total_tasks} tasks"
    elif total_tasks < MIN_TASKS:
        reason = f"only {total_tasks} test tasks; the minimum is {MIN_TASKS}"
    elif low <= 0 <= high:
        reason = "the margin of error includes zero"
    verdict = "inconclusive" if reason else "improved" if low > 0 else "worse"
    return {"verdict": verdict, "reason": reason, "low": low, "high": high}


def compare(exp, model, calls, group) -> dict:
    """Paired comparison of A and B for one model, using only complete tasks."""
    tasks = [t for t in exp.tasks if t.group == group]
    answers = {(t.id, v): [] for t in tasks for v in "AB"}
    errors = 0
    for call in calls:
        if (call["task_id"], call["version"]) in answers:
            if call["status"] == "answer":
                answers[call["task_id"], call["version"]].append(call)
            else:
                errors += 1

    rows, graded = [], {"A": [], "B": []}
    for task in tasks:
        if any(len(answers[task.id, v]) < exp.config.repetitions for v in "AB"):
            continue
        grades = {v: [grade(task, c["response"]) for c in answers[task.id, v]] for v in "AB"}
        rate = {v: mean(g["tool"] for g in grades[v]) for v in "AB"}
        chosen = {v: Counter(g["calls"] for g in grades[v]) for v in "AB"}
        rows.append(
            {
                "task": task,
                "rate": rate,
                "diff": rate["B"] - rate["A"],
                "calls": chosen,
                "answers": {
                    v: [
                        describe(c["response"], g["tool"])
                        for c, g in zip(answers[task.id, v], grades[v])
                    ]
                    for v in "AB"
                },
            }
        )
        for v in "AB":
            graded[v] += zip([task] * len(grades[v]), grades[v], answers[task.id, v])

    diffs = [r["diff"] for r in rows]
    return {
        **decide(diffs, len(tasks)),
        "diff": mean(diffs) if diffs else None,
        "tasks": len(tasks),
        "complete": len(rows),
        "errors": errors,
        "versions": {v: summarize(graded[v], model) for v in "AB"} if rows else None,
        "rows": rows,
        "worse": sorted((r for r in rows if r["diff"] < 0), key=lambda r: r["diff"]),
        "better": sum(d > 0 for d in diffs),
    }


def describe(response: str, right: bool) -> dict:
    """What one answer said, in a form a person can read."""
    calls = read_calls(response)
    if calls is None:
        return {"right": right, "invalid": True, "calls": [], "text": ""}
    text = json.loads(response)["choices"][0]["message"].get("content")
    return {
        "right": right,
        "invalid": False,
        "calls": [{"tool": name, "args": args} for name, args in calls],
        "text": text or "",
    }


def expected(task) -> str:
    if task.accept == "none":
        return "none"
    return " or ".join(" + ".join(sorted(c.tool for c in alt)) for alt in task.accept)


def export(db, exp) -> dict:
    """The test result as plain data, for the before-and-after screen."""
    models, last_call = [], 0
    for model in exp.config.models:
        calls = store.load_calls(db, exp.id, model)
        last_call = max([last_call, *(c["started_at"] for c in calls)])
        result = compare(exp, model, calls, "test")
        models.append(
            {
                "id": model.id,
                "simulated": model.base_url == "fake",
                **{
                    k: result[k]
                    for k in ("verdict", "reason", "diff", "low", "high", "errors", "versions")
                },
                "rows": [
                    {
                        "id": r["task"].id,
                        "prompt": r["task"].prompt,
                        "expected": expected(r["task"]),
                        **{k: r[k] for k in ("rate", "diff", "answers")},
                    }
                    for r in result["rows"]
                ],
            }
        )
    if not last_call:
        raise ValueError("nothing to export: run the experiment first")
    changes = []
    for a, b in zip(exp.tools["A"], exp.tools["B"]):
        if a["description"] != b["description"]:
            changes.append({"where": a["name"], "a": a["description"], "b": b["description"]})
        for name, param in a["parameters"].get("properties", {}).items():
            old, new = (
                p.get("description", "") for p in (param, b["parameters"]["properties"][name])
            )
            if old != new:
                changes.append({"where": f"{a['name']}, {name}", "a": old, "b": new})
    return {
        "experiment": exp.id,
        "about": exp.config.about,
        "last_call": last_call,
        "repetitions": exp.config.repetitions,
        "test_tasks": sum(t.group == "test" for t in exp.tasks),
        "tuning_tasks": sum(t.group == "tuning" for t in exp.tasks),
        "min_tasks": MIN_TASKS,
        "changes": changes,
        "models": models,
    }


def summarize(graded, model) -> dict:
    with_tool = [g["args"] for task, g, _ in graded if task.accept != "none"]
    tokens_in = sum(c["input_tokens"] or 0 for _, _, c in graded)
    tokens_out = sum(c["output_tokens"] or 0 for _, _, c in graded)
    priced = model.input_price is not None and model.output_price is not None
    return {
        "tool": mean(g["tool"] for _, g, _ in graded),
        "args": mean(with_tool) if with_tool else None,
        "extra": sum(g["extra"] for _, g, _ in graded),
        "invalid": sum(g["invalid"] for _, g, _ in graded),
        "tokens": tokens_in + tokens_out,
        "cost": (tokens_in * model.input_price + tokens_out * model.output_price) / 1e6
        if priced
        else None,
        "seconds": median(c["seconds"] for _, _, c in graded),
    }


def clean(text: str) -> str:
    """Server and model text is untrusted: drop terminal control sequences."""
    return "".join(c if c.isprintable() else " " for c in text)


def percent(value) -> str:
    return "-" if value is None else f"{value:.1%}"


def render(exp, model, result, group) -> str:
    out = ["", "=" * 72, clean(model.id)]
    if model.base_url == "fake":
        out.append("*** SIMULATED: fake model, not evidence ***")
    out.append("=" * 72)
    if group == "test":
        out.append(f"VERDICT: {result['verdict'].upper()}")
        if result["reason"]:
            out.append(f"Reason: {result['reason']}")
    else:
        out.append("TUNING group: for improving version B, it gives no verdict.")
    if result["errors"]:
        out.append(f"Provider failures still unanswered: {result['errors']} (not counted as wrong)")
    if not result["versions"]:
        return "\n".join([*out, "No task is complete in both versions."])
    out.append(
        f"Difference (B - A): {result['diff'] * 100:+.1f} percentage points,"
        f" 95% CI [{result['low'] * 100:+.1f}; {result['high'] * 100:+.1f}]"
    )
    out.append(
        f"Complete tasks: {result['complete']} of {result['tasks']}"
        f" | improved: {result['better']} | got worse: {len(result['worse'])}"
    )
    a, b = result["versions"]["A"], result["versions"]["B"]

    def line(label, key, show):
        out.append(f"{label:<28}{show(a[key]):>14}{show(b[key]):>14}")

    out += ["", f"{'':<28}{'A (current)':>14}{'B (new)':>14}"]
    line("Right tool (main metric)", "tool", percent)
    line("Right arguments (if used)", "args", percent)
    line("Unwanted calls", "extra", str)
    line("Invalid answers", "invalid", str)
    line("Tokens", "tokens", str)
    line("Estimated cost (US$)", "cost", lambda c: "no price" if c is None else f"{c:.4f}")
    line("Median time (s)", "seconds", lambda s: f"{s:.2f}")
    base = "cost" if a["cost"] else "tokens"
    if a[base]:
        name = "cost" if base == "cost" else "tokens"
        out.append(f"Change in {name}: {b[base] / a[base] - 1:+.1%}")
    if result["worse"]:
        out += ["", "Tasks that got worse:"]
    for row in result["worse"]:
        task = row["task"]
        out.append(f"- {clean(task.id)}: {percent(row['rate']['A'])} -> {percent(row['rate']['B'])}")
        out.append(f"    request:  {clean(task.prompt)}")
        out.append(f"    expected: {clean(expected(task))}")
        for v in "AB":
            chosen = ", ".join(f"{clean(c)} ({n}x)" for c, n in row["calls"][v].most_common())
            out.append(f"    {v}:        {chosen}")
    return "\n".join(out)
