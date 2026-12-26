# Command-line core: how the code works today

Date: 2026-12-26. Code at commit `bbea6ed`. This document describes only what exists; the reasons behind the choices are in `docs/decisions.md`.

## Summary

`toolverdict` compares two versions of the tool descriptions of an MCP server. Version A comes from the server and is saved in `tools.json`; version B is A with the descriptions replaced by `version_b.toml`. The same tasks are sent to each model in both versions, several times, and every raw answer is stored in SQLite. The report grades those answers again each time and gives one verdict per model: improved, worse or inconclusive. The tool a model asks for is never executed: only the import connects to the MCP server, and it only lists the tools. There are three commands (`import`, `run` and `report`); there is no API and no screen.

## Overview

```text
MCP server ──import──> tools.json (version A)
                            │
version_b.toml ────────────>├──> Experiment (A, B, tasks, id)
tasks.toml, experiment.toml >┘        │
                                     run ──> model API
                                      │         │
                                      └─ SQLite <┘ (raw request and answer)
                                           │
                               run / report ──> grades ──> verdict in the terminal
```

| File | Responsibility |
|---|---|
| `src/toolverdict/cli.py` | Commands, confirmation, progress and exit codes |
| `src/toolverdict/inputs.py` | Reading and validating the files, importing tools, version B and the id |
| `src/toolverdict/runner.py` | Call order, limits, retries and saving |
| `src/toolverdict/store.py` | SQLite tables and queries |
| `src/toolverdict/verdict.py` | Grades, bootstrap, verdict and report text |
| `src/toolverdict/fake.py` | Simulated model, with no network and no key |

The package requires Python 3.11 or newer and depends on `mcp`, `httpx2` and `pydantic`; `pytest` is in the development group (`pyproject.toml:5-17`).

## Commands

All three take the path to `experiment.toml` (`src/toolverdict/cli.py:87-99`).

| Command | What it does | Options |
|---|---|---|
| `import` | Lists the server's tools and writes `tools.json` in the experiment folder | none |
| `run` | Shows the plan, asks for confirmation, makes the missing calls and shows the report | `--group`, `--db`, `--yes` |
| `report` | Shows the report for what is in the database, without making calls | `--group`, `--db` |

- `--group` accepts `test` (default) or `tuning`; `--db` defaults to `toolverdict.db` in the current folder.
- **`import`** warns when the tools changed and then overwrites `tools.json` (`src/toolverdict/cli.py:19-23`).
- **`run`** validates every model and shows, for each one, the calls to make, the calls already done and the estimated tokens (`src/toolverdict/cli.py:34-44`). Without `--yes`, it continues only on `y` or `yes` (`src/toolverdict/cli.py:45-47`).
- Models run one after the other. If one stops, the next ones still run (`src/toolverdict/cli.py:50-61`).
- The progress counter appears only in an interactive terminal (`src/toolverdict/cli.py:56-57`).

| Exit code | Situation |
|---|---|
| 0 | Finished; for `run`, every call in the group has an answer |
| 1 | `run` declined at the confirmation, stopped or incomplete |
| 2 | File, configuration or import error, or invalid argument |
| 130 | Interrupted with Ctrl+C |

The codes come from `src/toolverdict/cli.py:45-47`, `src/toolverdict/cli.py:63-64` and `src/toolverdict/cli.py:101-108`; 2 for an invalid argument is the `argparse` default.

## Files of an experiment

The four files live in the same folder and are read by `Experiment` (`src/toolverdict/inputs.py:79-106`). The validation models reject unknown fields (`src/toolverdict/inputs.py:16-17`).

### `experiment.toml`

Fields in `src/toolverdict/inputs.py:39-76`:

| Field | Required | Meaning |
|---|---|---|
| `system_prompt` | yes | Sent in every call |
| `repetitions` | yes | Repetitions per task and per version |
| `temperature` | yes | Zero or more |
| `max_output_tokens` | yes | Output limit of each call |
| `[server] command`, `args` | one of the two | Local program, over stdio |
| `[server] url` | one of the two | Server over HTTP |
| `[[models]] id` | yes | Name sent to the provider |
| `[[models]] base_url` | yes | API address; `fake` uses the simulated model |
| `[[models]] api_key_env` | no | Name of the environment variable that holds the key |
| `[[models]] context_tokens` | yes | Context size of the model |
| `[[models]] requests_per_minute`, `requests_per_day`, `tokens_per_minute`, `tokens_per_day` | no | Provider limits |
| `[[models]] input_price`, `output_price` | no | US$ per million tokens |

The pair `base_url` and `id` cannot repeat (`src/toolverdict/inputs.py:113-118`).

### `tasks.toml`

Each `[[tasks]]` has `id`, `group` (`tuning` or `test`), `prompt` and `accept` (`src/toolverdict/inputs.py:20-36`). `accept` is a list of alternatives, each one with the full set of accepted calls, or `"none"` when no tool should be called:

```toml
accept = [[{ tool = "get_issue", args = { number = 42 } }]]
```

Loading rejects duplicate ids, tools that do not exist and arguments outside the tool's parameters (`src/toolverdict/inputs.py:141-150`).

### `version_b.toml`

Each `[tools.<name>]` can have `description` and `params.<parameter>`, which replaces the description of that parameter. The edit is applied to a copy of version A. Rejected: a tool or parameter that does not exist, any other field, and a file that changes nothing (`src/toolverdict/inputs.py:65-67`, `src/toolverdict/inputs.py:121-138`).

### `tools.json`

A list of objects with `name`, `description` and `parameters` (the input JSON Schema). `import` generates it; without it, `run` and `report` stop with an error (`src/toolverdict/inputs.py:86-89`).

## Identity of the experiment

The id is the first 12 characters of the SHA-256 of a JSON with the system prompt, repetitions, temperature, output limit, all tasks, and tools A and B (`src/toolverdict/inputs.py:93-106`).

- **Changing any of these creates another experiment**, which starts with no answers. That includes editing a tuning task.
- **Models, limits, prices and the server are outside the id.** Adding a model to the file keeps the answers of the others.

## Importing the tools

1. `server_target` returns the URL or the parameters of the local program, which runs in the experiment folder. The command `python` is replaced by the interpreter running `toolverdict` (`src/toolverdict/inputs.py:153-158`).
2. `fetch_tools` connects with the SDK's `Client`, goes through every page of `list_tools` and disconnects. Each read has a 60-second limit (`src/toolverdict/inputs.py:161-170`).
3. Names that do not match `[a-zA-Z0-9_-]{1,64}` are rejected (`src/toolverdict/inputs.py:171-173`).

The code passes no environment variables to the local program and no headers to the HTTP server.

## Running

### Order

The repetition is the outer loop and the task is the inner one. Versions A and B of the same task run back to back, and which one starts alternates with the task position and the repetition (`src/toolverdict/runner.py:20-26`).

### Request

`build_request` builds the body for `POST <base_url>/chat/completions` with the model, the system and user messages, the tools of the version, the temperature, a `seed` equal to the repetition number and `max_completion_tokens` (`src/toolverdict/runner.py:35-46`). The `tool_choice` field is not sent.

### Checks before starting

`check_model` refuses to run when the key variable is empty, or when the input estimate plus the output limit exceeds `context_tokens`, looking at every task in both versions (`src/toolverdict/runner.py:54-64`). The estimate uses one token per three characters of the request JSON (`src/toolverdict/runner.py:49-51`). The `context_tokens` value comes from the file and is not checked with the provider.

### Usage limits

`limit_wait` looks at the calls to the same model and address in the 60-second and 24-hour windows, adding up every experiment in the database (`src/toolverdict/runner.py:67-80`, `src/toolverdict/store.py:59-68`). Waits of up to 120 seconds happen on the spot; above that, the model stops and the message gives the time (`src/toolverdict/runner.py:83-86`).

### Classifying the response

Defined in `src/toolverdict/runner.py:89-102` and applied in `src/toolverdict/runner.py:112-149`:

| Situation | Class | Effect |
|---|---|---|
| HTTP 200 with `choices` | `answer` | Saved and graded |
| Error with code `tool_use_failed` | `answer` | Saved and graded as invalid |
| HTTP 200 without `choices` | `error` | Retried |
| HTTP 408, 409, 425, 429, 500, 502, 503 or 504 | `error` | Retried |
| Timeout or network failure | `error` | Retried |
| Any other HTTP code | `fatal` | Saved as `error`, and the model stops |

- Each call has up to three attempts. The wait between them follows the `retry-after` header in seconds or, without it, 2 and then 4 seconds (`src/toolverdict/runner.py:105-109`, `src/toolverdict/runner.py:146-148`).
- After three calls in a row without an answer, the model stops (`src/toolverdict/runner.py:165-167`).
- The time limit of each request is 300 seconds (`src/toolverdict/runner.py:159`).

### Resuming

Each attempt is saved before the next action. On the next run, `pending` builds the same order and removes whatever already has an `answer`; whatever is an `error` goes back to the queue (`src/toolverdict/runner.py:29-32`). A call in progress at the moment of a crash is not saved and is made again.

## Database

Schema in `src/toolverdict/store.py:6-27`.

- **`experiments`**: `id`, `created_at` and `definition`, the full JSON that generated the id.
- **`calls`**: one row per experiment, address, model, task, version and repetition, which together are the primary key. It holds `status` (`answer` or `error`), start, duration, input and output tokens, and the raw request and response.

A new attempt replaces the previous row, so only the last result is kept (`src/toolverdict/store.py:45-48`). Times are seconds since 1970. The reference from `calls` to `experiments` is declared, but the code does not turn on SQLite's foreign key checks. Opening a database that does not exist creates it, including in `report` (`src/toolverdict/store.py:30-34`).

## Grades and verdict

### Grading each answer

`grade` compares the requested calls with the task's alternatives (`src/toolverdict/verdict.py:34-58`):

| Measure | Rule |
|---|---|
| Right tool (main metric) | The set of called names equals that of some alternative; with `"none"`, no call |
| Right arguments | Right tool, and every argument listed in `accept` has the expected value; unlisted ones are ignored |
| Unwanted calls | Calls beyond the closest alternative, including repeated ones |
| Invalid answer | No `choices`, or cut off by the output limit (`finish_reason` equal to `length`) |

- Text is compared ignoring case and surrounding spaces (`src/toolverdict/verdict.py:28-31`).
- Arguments with broken JSON fail the arguments, not the tool (`src/toolverdict/verdict.py:19-24`).
- An invalid answer fails both tool and arguments, even in a `"none"` task (`src/toolverdict/verdict.py:36-37`).

### Comparison

1. Only tasks with every repetition answered in A and in B are used (`src/toolverdict/verdict.py:96-98`).
2. For each task, the share of right answers in each version and the difference B - A are computed (`src/toolverdict/verdict.py:99-102`).
3. The 95% interval comes from 10,000 resamples of the tasks, with seed 42 (`src/toolverdict/verdict.py:8-10`, `src/toolverdict/verdict.py:61-66`).

### Verdict

`decide` applies the rules in this order (`src/toolverdict/verdict.py:69-80`):

1. Some task is not complete: inconclusive.
2. Fewer than 40 tasks in the group: inconclusive.
3. The interval includes zero: inconclusive.
4. The whole interval is above zero: improved. All below: worse.

### Report

`render` shows the verdict and its reason, unanswered provider failures, the difference with its interval, the A and B table, the change in cost, and the list of tasks that got worse, with what each version called (`src/toolverdict/verdict.py:146-199`).

- Without configured prices, or with zero cost in A, the change is shown in tokens (`src/toolverdict/verdict.py:182-185`).
- The tuning group gets a notice instead of a verdict (`src/toolverdict/verdict.py:151-156`).
- The simulated model gets the "SIMULATED" mark (`src/toolverdict/verdict.py:148-149`).
- With missing data, the difference and interval of the complete tasks still appear, next to the reason.
- With more than one model in the test group, there is a notice about wrong verdicts by luck (`src/toolverdict/cli.py:76-77`).

## Simulated model

With `base_url = "fake"`, the HTTP client uses an in-memory transport and the rest of the path is the same as for a real model (`src/toolverdict/runner.py:154-161`). It picks the tool whose name and description share the most words with the request, comparing the first five letters, and adds noise that depends on the `seed` and the request (`src/toolverdict/fake.py:26-36`). Below 1.2 points, it calls no tool. Arguments are filled in by parameter type (`src/toolverdict/fake.py:18-23`).

## Security

| Rule | Where it is |
|---|---|
| Never execute the chosen tool | Only `fetch_tools` connects to the server, and it only lists (`src/toolverdict/inputs.py:161-177`); test in `tests/test_runner.py:61-87` |
| Start only the configured program | The command comes from `[server]`, and only `import` uses it (`src/toolverdict/cli.py:11-14`) |
| Untrusted text | `clean` replaces control characters with spaces before printing (`src/toolverdict/verdict.py:137-139`) |
| Keys out of the database and messages | The key goes only in the header and is replaced by `[key]` if the provider repeats it (`src/toolverdict/runner.py:138-145`, `src/toolverdict/runner.py:158`) |
| Keys and databases out of Git | `.gitignore:1-6` |

The program does not read `.env` by itself: `.env.example:1` points to `uv run --env-file .env`.

## Example

The folder `examples/issue_tracker/` has a server with six similar tools, all of which fail if executed (`examples/issue_tracker/server.py:10-11`). There are 42 test tasks, six of them with no tool, and 7 tuning tasks. `experiment.toml` uses the simulated model and has commented blocks for Groq and Ollama (`examples/issue_tracker/experiment.toml:12-32`).

With 3 repetitions, that is 252 calls per model in the test group.

## Tests

There are 41 cases, with no internet and no key. The import tests start processes and open a local port.

| File | What it covers |
|---|---|
| `tests/test_inputs.py` | Import over stdio and HTTP, limits of version B, task validation and the experiment id |
| `tests/test_runner.py` | Tool never executed, resuming, interleaved order, provider errors, hidden key, limits and context |
| `tests/test_verdict.py` | The three verdicts, few tasks, missing data, grades, separation of the groups and text cleaning |

`tests/conftest.py:12-42` creates a copy of the example with three test tasks and one tuning task.
