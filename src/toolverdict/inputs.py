"""Everything that enters an experiment: MCP tools, tasks, version B and models."""

import copy
import hashlib
import json
import re
import sys
import tomllib
from pathlib import Path
from typing import Any, Literal

from mcp import Client, StdioServerParameters
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ExpectedCall(Strict):
    tool: str
    args: dict[str, Any] = {}


class Task(Strict):
    id: str
    group: Literal["tuning", "test"]
    prompt: str
    # Alternatives; each one is a full set of calls. "none" = no tool should be called.
    accept: Literal["none"] | list[list[ExpectedCall]]

    @model_validator(mode="after")
    def no_empty_alternatives(self):
        if not self.accept or not all(self.accept):
            raise ValueError(f'task {self.id}: use accept = "none" when no tool should be called')
        return self


class Server(Strict):
    command: str | None = None
    args: list[str] = []
    url: str | None = None

    @model_validator(mode="after")
    def one_transport(self):
        if bool(self.command) == bool(self.url):
            raise ValueError("[server] needs either command or url")
        return self


class Model(Strict):
    id: str
    base_url: str  # "fake" = simulated model, no network
    api_key_env: str | None = None
    # Required: Ollama cuts long prompts silently, which would hurt only the longer version.
    context_tokens: int = Field(gt=0)
    requests_per_minute: int | None = Field(None, gt=0)
    requests_per_day: int | None = Field(None, gt=0)
    tokens_per_minute: int | None = Field(None, gt=0)
    tokens_per_day: int | None = Field(None, gt=0)
    input_price: float | None = Field(None, ge=0)  # US$ per million tokens
    output_price: float | None = Field(None, ge=0)


class ToolEdit(Strict):
    description: str | None = None
    params: dict[str, str] = {}


class Config(Strict):
    about: str = ""  # what A and B are, in one or two sentences for the reader of the result
    system_prompt: str
    repetitions: int = Field(gt=0)
    temperature: float = Field(ge=0)
    max_output_tokens: int = Field(gt=0)
    server: Server
    models: list[Model] = Field(min_length=1)


class Experiment:
    """An experiment folder: experiment.toml, tools.json, tasks.toml and version_b.toml."""

    def __init__(self, path: Path):
        folder = path.parent
        self.config = load_config(path)
        self.tasks = [Task(**t) for t in read_toml(folder / "tasks.toml")["tasks"]]
        tools_file = folder / "tools.json"
        if not tools_file.exists():
            raise ValueError(f"{tools_file} does not exist. Run first: toolverdict import {path}")
        tools_a = json.loads(tools_file.read_text(encoding="utf-8"))
        edits = read_toml(folder / "version_b.toml")["tools"]
        self.tools = {"A": tools_a, "B": apply_edits(tools_a, edits)}
        check_tasks(self.tasks, tools_a)
        # Whatever can change an answer defines the experiment; limits, prices and models do not.
        self.definition = json.dumps(
            {
                "system_prompt": self.config.system_prompt,
                "repetitions": self.config.repetitions,
                "temperature": self.config.temperature,
                "max_output_tokens": self.config.max_output_tokens,
                "tasks": [t.model_dump() for t in self.tasks],
                "tools": self.tools,
            },
            sort_keys=True,
            ensure_ascii=False,
        )
        self.id = hashlib.sha256(self.definition.encode()).hexdigest()[:12]


def read_toml(path: Path) -> dict:
    return tomllib.loads(path.read_text(encoding="utf-8"))


def load_config(path: Path) -> Config:
    config = Config(**read_toml(path))
    keys = [(m.base_url, m.id) for m in config.models]
    if len(set(keys)) < len(keys):
        raise ValueError("duplicate model in experiment.toml")
    return config


def apply_edits(tools: list[dict], edits: dict) -> list[dict]:
    """Version B: only descriptions change. Names, types and required fields stay locked."""
    result = copy.deepcopy(tools)
    by_name = {t["name"]: t for t in result}
    for name, raw in edits.items():
        edit = ToolEdit(**raw)
        if name not in by_name:
            raise ValueError(f"version_b.toml: tool {name!r} does not exist")
        if edit.description is not None:
            by_name[name]["description"] = edit.description
        properties = by_name[name]["parameters"].get("properties", {})
        for param, text in edit.params.items():
            if param not in properties:
                raise ValueError(f"version_b.toml: {name!r} has no parameter {param!r}")
            properties[param]["description"] = text
    if result == tools:
        raise ValueError("version_b.toml changes nothing compared to version A")
    return result


def check_tasks(tasks: list[Task], tools: list[dict]) -> None:
    if len({t.id for t in tasks}) < len(tasks):
        raise ValueError("tasks.toml: duplicate ids")
    params = {t["name"]: t["parameters"].get("properties", {}) for t in tools}
    for task in tasks:
        for call in [] if task.accept == "none" else sum(task.accept, []):
            if call.tool not in params:
                raise ValueError(f"task {task.id}: tool {call.tool!r} does not exist")
            if unknown := set(call.args) - set(params[call.tool]):
                raise ValueError(f"task {task.id}: {call.tool!r} has no {sorted(unknown)}")


def server_target(server: Server, folder: Path) -> str | StdioServerParameters:
    if server.url:
        return server.url
    # "python" is not on every PATH (macOS ships only python3); use the one running us.
    command = sys.executable if server.command == "python" else server.command
    return StdioServerParameters(command=command, args=server.args, cwd=folder)


async def fetch_tools(target) -> list[dict]:
    """List the tools and disconnect. This is the only place that talks to an MCP server."""
    tools, cursor = [], None
    async with Client(target, read_timeout_seconds=60) as client:
        while True:
            page = await client.list_tools(cursor=cursor)
            tools += page.tools
            cursor = page.next_cursor
            if cursor is None:
                break
    for tool in tools:
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,64}", tool.name):
            raise ValueError(f"tool name not accepted by model APIs: {tool.name!r}")
    return [
        {"name": t.name, "description": t.description or "", "parameters": t.input_schema}
        for t in tools
    ]
