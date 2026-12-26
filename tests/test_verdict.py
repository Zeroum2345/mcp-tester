import json

import pytest

from toolverdict import runner, verdict
from toolverdict.inputs import Task


@pytest.mark.parametrize(
    "diffs, expected",
    [
        ([1 / 3] * 20 + [0] * 20, "improved"),
        ([-1 / 3] * 20 + [0] * 20, "worse"),
        ([1 / 3, -1 / 3] * 20, "inconclusive"),
        ([0] * 40, "inconclusive"),
    ],
)
def test_verdict(diffs, expected):
    assert verdict.decide(diffs, 40)["verdict"] == expected
    assert verdict.decide(diffs, 40) == verdict.decide(diffs, 40)


def test_few_tasks_are_always_inconclusive():
    result = verdict.decide([1.0] * 39, 39)
    assert result["verdict"] == "inconclusive" and "minimum" in result["reason"]


def test_missing_tasks_are_always_inconclusive():
    result = verdict.decide([1.0] * 40, 41)
    assert result["verdict"] == "inconclusive" and "missing data in 1 of 41" in result["reason"]


def answer(*calls, finish="tool_calls"):
    calls = [{"function": {"name": n, "arguments": a}} for n, a in calls]
    return json.dumps({"choices": [{"finish_reason": finish, "message": {"tool_calls": calls}}]})


def task(accept):
    return Task(id="t", group="test", prompt="p", accept=accept)


GET = [[{"tool": "get", "args": {"n": 1, "s": "Open"}}]]


@pytest.mark.parametrize(
    "accept, response, tool, args, extra",
    [
        (GET, answer(("get", '{"n": 1, "s": " open", "more": 2}')), True, True, 0),
        (GET, answer(("get", '{"n": 2, "s": "open"}')), True, False, 0),
        (GET, answer(("get", "{broken")), True, False, 0),
        (GET, answer(("list", "{}")), False, False, 1),
        (GET, answer(), False, False, 0),
        (GET, answer(("get", '{"n": 1, "s": "open"}'), ("list", "{}")), False, False, 1),
        (GET, answer(("get", '{"n": 1, "s": "open"}'), ("get", "{}")), True, True, 1),
        ([[{"tool": "a"}], [{"tool": "b"}, {"tool": "c"}]], answer(("c", "{}"), ("b", "{}")), True, True, 0),
        ("none", answer(), True, True, 0),
        ("none", answer(("get", "{}")), False, False, 1),
        # A cut-off answer has no call, but the model did not decide to call nothing.
        ("none", answer(finish="length"), False, False, 0),
        ("none", json.dumps({"error": {"code": "tool_use_failed"}}), False, False, 0),
    ],
)
def test_grade(accept, response, tool, args, extra):
    result = verdict.grade(task(accept), response)
    assert (result["tool"], result["args"], result["extra"]) == (tool, args, extra)


def test_tuning_tasks_never_reach_the_test_result(exp, db):
    model = exp.config.models[0]
    runner.run_model(db, exp, model, "tuning", lambda *_: None)
    calls = verdict.compare(exp, model, runner.store.load_calls(db, exp.id, model), "test")
    assert calls["complete"] == 0 and calls["tasks"] == 3


def test_terminal_sequences_are_removed():
    assert "\x1b" not in verdict.clean("\x1b[2Jfake verdict\r\n")
