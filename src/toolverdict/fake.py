"""Simulated model: picks the tool whose description shares most words with the request.

It proves the pipeline works without network or key. It says nothing about real models.
"""

import json
import random
import re

import httpx2


def words(text: str) -> set[str]:
    # First 5 letters, so "comment" and "commented" match.
    return {w[:5] for w in re.findall(r"\w{4,}", text.lower())}


def argument(schema: dict, prompt: str):
    if "enum" in schema:
        return next((v for v in schema["enum"] if words(str(v)) & words(prompt)), schema["enum"][0])
    if schema.get("type") == "integer":
        return int((re.findall(r"\d+", prompt) or [0])[0])
    return prompt


def respond(request: httpx2.Request) -> httpx2.Response:
    body = json.loads(request.content)
    prompt = body["messages"][-1]["content"]
    noise = random.Random(f"{body['seed']} {prompt}")

    def score(tool):
        shared = words(prompt) & words(f"{tool['name'].replace('_', ' ')} {tool['description']}")
        return len(shared) + noise.uniform(0, 1.2)

    scored = [(score(t["function"]), t["function"]) for t in body["tools"]]
    best, tool = max(scored, key=lambda s: s[0])
    message = {"role": "assistant", "content": "Sure!"}
    if best >= 1.2:
        properties = tool["parameters"].get("properties", {})
        args = {name: argument(schema, prompt) for name, schema in properties.items()}
        function = {"name": tool["name"], "arguments": json.dumps(args, ensure_ascii=False)}
        message = {
            "role": "assistant",
            "content": None,
            "tool_calls": [{"id": "call_0", "type": "function", "function": function}],
        }
    return httpx2.Response(
        200,
        json={
            "model": body["model"],
            "choices": [{"index": 0, "finish_reason": "stop", "message": message}],
            "usage": {
                "prompt_tokens": len(request.content) // 4,
                "completion_tokens": len(json.dumps(message)) // 4,
            },
        },
    )
