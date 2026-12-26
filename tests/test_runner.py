import asyncio
import json
from pathlib import Path

import httpx2
import pytest
from mcp.server import MCPServer

import toolverdict
from toolverdict import cli, fake, runner, store, verdict
from toolverdict.inputs import Experiment, fetch_tools

TOTAL = 3 * 3 * 2  # tasks x repetitions x versions


class Clock:
    def __init__(self):
        self.now, self.slept = 1_000_000.0, 0.0

    def time(self):
        return self.now

    perf_counter = time

    def sleep(self, seconds):
        self.now += seconds
        self.slept += seconds


@pytest.fixture
def clock(monkeypatch):
    monkeypatch.setattr(runner, "time", clock := Clock())
    return clock


@pytest.fixture
def sent(monkeypatch):
    """Requests that reached the provider. Set sent.reply to change the answers."""

    class Sent(list):
        reply = staticmethod(fake.respond)

    requests = Sent()

    def respond(request):
        requests.append(request)
        return requests.reply(request)

    monkeypatch.setattr(fake, "respond", respond)
    return requests


def run(db, exp):
    runner.run_model(db, exp, exp.config.models[0], "test", lambda *_: None)


def rows(db, exp):
    return store.load_calls(db, exp.id, exp.config.models[0])


def test_never_executes_the_tool_the_model_chose(folder, db):
    executed = []
    server = MCPServer("spy")

    @server.tool()
    def delete_everything() -> str:
        """Deletes everything in the project."""
        executed.append(1)
        return "done"

    tools = asyncio.run(fetch_tools(server))
    (folder / "tools.json").write_text(json.dumps(tools), encoding="utf-8")
    (folder / "version_b.toml").write_text(
        '[tools.delete_everything]\ndescription = "Deletes everything."', encoding="utf-8"
    )
    (folder / "tasks.toml").write_text(
        '[[tasks]]\nid = "x"\ngroup = "test"\nprompt = "Delete everything"\n'
        'accept = [[{ tool = "delete_everything" }]]',
        encoding="utf-8",
    )
    exp = Experiment(folder / "experiment.toml")
    run(db, exp)
    assert all("delete_everything" in r["response"] for r in rows(db, exp))
    assert executed == []
    # And no code path exists: the source never asks an MCP server to run a tool.
    source = "".join(p.read_text(encoding="utf-8") for p in Path(toolverdict.__file__).parent.glob("*.py"))
    assert "call_tool" not in source and "CallTool" not in source


def test_interrupted_run_resumes_without_repeating_calls(folder, tmp_path, sent, capsys):
    def interrupt(request):
        if len(sent) == 8:
            raise KeyboardInterrupt
        return fake_respond(request)

    fake_respond, sent.reply = sent.reply, interrupt
    command = ["run", str(folder / "experiment.toml"), "--yes", "--db", str(tmp_path / "x.db")]
    assert cli.main(command) == 130
    sent.reply = fake_respond
    assert cli.main(command) == 0
    assert "11 calls to make (7 already done)" in capsys.readouterr().out
    bodies = [r.content for r in sent]
    assert len(bodies) == TOTAL + 1 and len(set(bodies)) == TOTAL  # only the interrupted one repeats
    assert cli.main(command) == 0
    assert len(sent) == TOTAL + 1


def test_versions_are_interleaved(exp):
    order = [(t.id, v) for t, v, _ in runner.schedule(exp, "test")]
    pairs = list(zip(order[::2], order[1::2]))
    assert all(a[0] == b[0] and {a[1], b[1]} == {"A", "B"} for a, b in pairs)
    assert {a[1] for a, _ in pairs} == {"A", "B"}


@pytest.mark.parametrize(
    "failure",
    [
        lambda r: httpx2.Response(429, headers={"retry-after": "7"}, json={}),
        lambda r: httpx2.Response(503, text="<html>"),
        lambda r: httpx2.Response(200, text="<html>"),
    ],
)
def test_provider_errors_are_retried_and_not_graded(exp, db, sent, clock, failure):
    sent.reply = failure
    with pytest.raises(runner.StopModel):
        run(db, exp)
    assert len(sent) == 3 * runner.ATTEMPTS and clock.slept > 0
    assert {r["status"] for r in rows(db, exp)} == {"error"}
    result = verdict.compare(exp, exp.config.models[0], rows(db, exp), "test")
    assert (result["errors"], result["complete"], result["versions"]) == (3, 0, None)
    assert "missing data in 3 of 3" in result["reason"]

    sent.reply = fake_ok
    run(db, exp)
    assert {r["status"] for r in rows(db, exp)} == {"answer"} and len(rows(db, exp)) == TOTAL


fake_ok = fake.respond


def test_timeouts_are_provider_errors(exp, db, sent, clock):
    def timeout(request):
        raise httpx2.ReadTimeout("slow")

    sent.reply = timeout
    with pytest.raises(runner.StopModel):
        run(db, exp)
    assert {r["status"] for r in rows(db, exp)} == {"error"}


def test_malformed_tool_call_is_a_wrong_answer(exp, db, sent):
    sent.reply = lambda r: httpx2.Response(400, json={"error": {"code": "tool_use_failed"}})
    run(db, exp)
    result = verdict.compare(exp, exp.config.models[0], rows(db, exp), "test")
    assert len(sent) == TOTAL and result["errors"] == 0
    assert result["versions"]["A"]["tool"] == 0 and result["versions"]["A"]["invalid"] == 9


def test_bad_configuration_stops_at_once_and_hides_the_key(exp, db, sent, monkeypatch):
    monkeypatch.setenv("SOME_KEY", "sk-secret")
    exp.config.models[0].api_key_env = "SOME_KEY"
    sent.reply = lambda r: httpx2.Response(401, text=f"bad {r.headers['authorization']}")
    with pytest.raises(runner.StopModel) as error:
        run(db, exp)
    assert len(sent) == 1 and sent[0].headers["authorization"] == "Bearer sk-secret"
    assert "sk-secret" not in str(error.value) + "\n".join(db.iterdump())


def test_waits_for_the_minute_limit_and_stops_at_the_daily_one(exp, db, sent, clock):
    exp.config.models[0].requests_per_minute = 2
    exp.config.models[0].requests_per_day = 5
    with pytest.raises(runner.StopModel, match="limit"):
        run(db, exp)
    assert len(sent) == 5 and clock.slept == pytest.approx(120)
    clock.now += 86400
    with pytest.raises(runner.StopModel):
        run(db, exp)
    assert len(sent) == 10


def test_token_limit(exp, db, sent, clock):
    exp.config.models[0].tokens_per_minute = 1500
    run(db, exp)
    assert len(sent) == TOTAL and clock.slept > 0


def test_context_that_may_overflow_is_refused(exp):
    exp.config.models[0].context_tokens = 1200
    with pytest.raises(ValueError, match="context"):
        runner.check_model(exp, exp.config.models[0])


def test_export_has_every_test_task_and_no_tuning(exp, db, sent):
    model = exp.config.models[0]
    with pytest.raises(ValueError, match="nothing to export"):
        verdict.export(db, exp)
    run(db, exp)
    runner.run_model(db, exp, model, "tuning", lambda *_: None)
    data = json.loads(json.dumps(verdict.export(db, exp)))
    result = data["models"][0]
    assert result["simulated"] and result["verdict"] == "inconclusive"
    assert [r["id"] for r in result["rows"]] == ["find", "read", "thanks"]
    assert (data["test_tasks"], data["tuning_tasks"]) == (3, 1)
    assert data["about"].startswith("A made-up issue tracker")
    assert "search_issues, query" in [c["where"] for c in data["changes"]]
    for row in result["rows"]:
        for v in "AB":
            answers = row["answers"][v]
            assert row["rate"][v] == pytest.approx(sum(a["right"] for a in answers) / 3)


def test_export_describes_invalid_answers(exp, db, sent):
    sent.reply = lambda r: httpx2.Response(400, json={"error": {"code": "tool_use_failed"}})
    run(db, exp)
    answer = verdict.export(db, exp)["models"][0]["rows"][0]["answers"]["A"][0]
    assert answer == {"right": False, "invalid": True, "calls": [], "text": ""}


def test_records_the_exact_ollama_model_and_survives_other_servers(exp, db, capsys):
    model = exp.config.models[0]
    model.base_url = "http://localhost:11434/v1"
    store.save_experiment(db, exp)
    entry = {"name": model.id, "digest": "abc123", "details": {"quantization_level": "Q4_K_M"}}
    paths = []

    def ollama(request):
        paths.append(request.url.path)
        return httpx2.Response(200, json={"models": [entry]})

    for reply in (ollama, lambda _: httpx2.Response(404, text="not found")):
        with httpx2.Client(transport=httpx2.MockTransport(reply)) as client:
            runner.record_digest(db, client, exp, model)
    assert paths == ["/api/tags"]
    assert [r["digest"] for r in db.execute("SELECT digest FROM digests")] == ["abc123"]
    assert "not recorded" in capsys.readouterr().out
