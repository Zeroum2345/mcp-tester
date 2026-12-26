import asyncio
import json
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest
from conftest import EXAMPLE

from toolverdict.inputs import (
    Experiment, Server, Task, apply_edits, check_tasks, fetch_tools, server_target,
)


def saved_tools():
    return json.loads((EXAMPLE / "tools.json").read_text(encoding="utf-8"))


def test_imports_over_stdio():
    target = server_target(Server(command="python", args=["server.py"]), EXAMPLE)
    assert asyncio.run(fetch_tools(target)) == saved_tools()


def test_imports_over_http():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    code = f"from server import mcp; mcp.run('streamable-http', port={port})"
    process = subprocess.Popen([sys.executable, "-c", code], cwd=EXAMPLE, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", port), 1).close()
                break
            except OSError:
                time.sleep(0.1)
        target = server_target(Server(url=f"http://127.0.0.1:{port}/mcp"), Path("."))
        assert asyncio.run(fetch_tools(target)) == saved_tools()
    finally:
        process.terminate()
        process.wait()


def test_version_b_changes_only_descriptions():
    a = saved_tools()
    b = apply_edits(a, {"search_issues": {"description": "new", "params": {"query": "words"}}})
    assert a == saved_tools()
    tool = b[0]
    assert tool["description"] == "new"
    assert tool["parameters"]["properties"]["query"].pop("description") == "words"
    assert {**tool, "description": a[0]["description"]} == a[0]


@pytest.mark.parametrize(
    "edits",
    [
        {},
        {"nope": {"description": "x"}},
        {"get_issue": {"params": {"nope": "x"}}},
        {"get_issue": {"name": "renamed"}},
    ],
)
def test_version_b_rejects_anything_else(edits):
    with pytest.raises(ValueError):
        apply_edits(saved_tools(), edits)


def test_tasks_are_validated():
    with pytest.raises(ValueError):
        Task(id="x", group="test", prompt="p", accept=[])
    for call in ({"tool": "nope"}, {"tool": "get_issue", "args": {"nope": 1}}):
        with pytest.raises(ValueError):
            check_tasks([Task(id="x", group="test", prompt="p", accept=[[call]])], saved_tools())


def test_only_what_changes_answers_changes_the_experiment(folder):
    path = folder / "experiment.toml"
    original, text = Experiment(path).id, path.read_text(encoding="utf-8")
    path.write_text(text + "\nrequests_per_day = 5\n", encoding="utf-8")
    assert Experiment(path).id == original
    path.write_text(text.replace("temperature = 0.7", "temperature = 0"), encoding="utf-8")
    assert Experiment(path).id != original


def test_filesystem_study_loads_and_mentions_only_its_own_tools():
    exp = Experiment(EXAMPLE.parent.parent / "studies" / "filesystem" / "experiment.toml")
    texts = json.dumps(exp.tools["B"])
    # Tools that release 2.6.0 has and 1.0.0 does not.
    assert not [t for t in ("append_file", "copy_file", "delete_file", "delete_directory") if t in texts]
    test = [t for t in exp.tasks if t.group == "test"]
    prompts = {t.prompt for t in exp.tasks}
    assert len(test) == 80 and len(prompts) == len(exp.tasks)
