import shutil
from pathlib import Path

import pytest

from toolverdict import store
from toolverdict.inputs import Experiment

EXAMPLE = Path(__file__).parent.parent / "examples" / "issue_tracker"


@pytest.fixture
def folder(tmp_path):
    """A copy of the example whose test group has only 3 tasks."""
    shutil.copytree(EXAMPLE, tmp_path / "exp")
    tasks = """
[[tasks]]
id = "find"
group = "test"
prompt = "Find issues about login"
accept = [[{ tool = "search_issues" }]]

[[tasks]]
id = "read"
group = "test"
prompt = "Show issue 42"
accept = [[{ tool = "get_issue", args = { number = 42 } }]]

[[tasks]]
id = "thanks"
group = "test"
prompt = "Thanks!"
accept = "none"

[[tasks]]
id = "tune"
group = "tuning"
prompt = "Close issue 1"
accept = [[{ tool = "close_issue" }]]
"""
    (tmp_path / "exp" / "tasks.toml").write_text(tasks, encoding="utf-8")
    return tmp_path / "exp"


@pytest.fixture
def exp(folder):
    return Experiment(folder / "experiment.toml")


@pytest.fixture
def db():
    return store.connect(":memory:")
