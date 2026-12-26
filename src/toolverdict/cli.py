import argparse
import asyncio
import json
import sys
from pathlib import Path

from . import runner, store, verdict
from .inputs import Experiment, fetch_tools, load_config, server_target


def cmd_import(args) -> int:
    server = load_config(args.experiment).server
    try:
        tools = asyncio.run(fetch_tools(server_target(server, args.experiment.parent)))
    except Exception as e:
        while isinstance(e, BaseExceptionGroup):
            e = e.exceptions[0]
        raise ValueError(f"could not import the tools: {type(e).__name__}: {e}") from e
    path = args.experiment.parent / "tools.json"
    text = json.dumps(tools, ensure_ascii=False, indent=2) + "\n"
    if path.exists() and path.read_text(encoding="utf-8") != text:
        print("Warning: the tools changed. This creates a new experiment.")
    path.write_text(text, encoding="utf-8")
    print(f"{len(tools)} tools saved to {path}:")
    for tool in tools:
        print(f"- {tool['name']}: {verdict.clean(tool['description'])[:90]}")
    return 0


def cmd_run(args) -> int:
    exp, db = Experiment(args.experiment), store.connect(args.db)
    plan = {}
    print(f"Experiment {exp.id}, group {args.group}")
    for i, model in enumerate(exp.config.models):
        runner.check_model(exp, model)
        todo = runner.pending(db, exp, model, args.group)
        done = sum(1 for _ in runner.schedule(exp, args.group)) - len(todo)
        tokens = sum(runner.estimate_tokens(runner.build_request(exp, model, *s)) for s in todo)
        most = tokens + len(todo) * exp.config.max_output_tokens
        print(
            f"- {model.id}: {len(todo)} calls to make ({done} already done),"
            f" ~{tokens} input tokens, at most ~{most} with output"
        )
        plan[i] = len(todo)
    if any(plan.values()) and not args.yes:
        if input("Run now? [y/N] ").strip().lower() not in ("y", "yes"):
            return 1
    store.save_experiment(db, exp)
    stopped = False
    for i, model in enumerate(exp.config.models):
        if not plan[i]:
            continue
        try:
            runner.run_model(
                db, exp, model, args.group,
                lambda i, n: sys.stdout.isatty()
                and print(f"\r{model.id}: {i}/{n}", end="\n" if i == n else "", flush=True),
            )
        except runner.StopModel as e:
            stopped = True
            print(f"\n{model.id} stopped: {verdict.clean(str(e))}. Run again to continue.")
    report(db, exp, args.group)
    incomplete = any(runner.pending(db, exp, m, args.group) for m in exp.config.models)
    return 1 if stopped or incomplete else 0


def cmd_report(args) -> int:
    report(store.connect(args.db), Experiment(args.experiment), args.group)
    return 0


def cmd_export(args) -> int:
    data = verdict.export(store.connect(args.db), Experiment(args.experiment))
    args.out.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Test result saved to {args.out}")
    return 0


def report(db, exp, group) -> None:
    for model in exp.config.models:
        result = verdict.compare(exp, model, store.load_calls(db, exp.id, model), group)
        print(verdict.render(exp, model, result, group))
    if len(exp.config.models) > 1 and group == "test":
        print("\nEvery extra model raises the chance of a wrong verdict by luck.")


def main(argv=None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")  # Windows pipes may not be UTF-8
    parser = argparse.ArgumentParser(
        prog="toolverdict", description="Did the new MCP tool descriptions help or hurt?"
    )
    commands = parser.add_subparsers(required=True)
    for name, function, text in (
        ("import", cmd_import, "list the server's tools and save them to tools.json"),
        ("run", cmd_run, "run (or resume) the experiment and show the report"),
        ("report", cmd_report, "show the report for what is already saved"),
        ("export", cmd_export, "save the test result as JSON for the before-and-after screen"),
    ):
        command = commands.add_parser(name, help=text)
        command.add_argument("experiment", type=Path, help="path to experiment.toml")
        command.set_defaults(function=function)
        if name != "import":
            command.add_argument("--db", default="toolverdict.db")
        if name in ("run", "report"):
            command.add_argument("--group", choices=("test", "tuning"), default="test")
        if name == "export":
            command.add_argument("--out", type=Path, default="result.json")
        if name == "run":
            command.add_argument("--yes", action="store_true", help="skip the confirmation")
    args = parser.parse_args(argv)
    try:
        return args.function(args)
    except KeyboardInterrupt:
        print("\nInterrupted. Every answer so far is saved; run again to continue.")
        return 130
    except (ValueError, OSError, EOFError) as e:
        print(f"Error: {verdict.clean(str(e))}", file=sys.stderr)
        return 2
