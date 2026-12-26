# toolverdict

[Português](README.pt-BR.md)

**Find out whether new tool descriptions really help AI models, or only cost more.**

AI models use tools, such as reading a file or searching a calendar, through MCP servers. They choose a tool by reading its description, so rewriting that text can help or hurt.

toolverdict answers with a controlled experiment. It gives the same tasks to the same models, several times, with the current descriptions (A) and with the new ones (B). Each model gets a verdict: improved, got worse or inconclusive. With it come the margin of error, the change in cost and the tasks that got worse.

In the first study, an official rewrite used about 53% more tokens, and the test could not show that it helped.

**[See the results of the study](https://zeroum2345.github.io/mcp-tester/)**, or [the design system of that page](https://zeroum2345.github.io/mcp-tester/design.html).

![Before and after: the same 80 tasks with the current and the new descriptions. The verdict is inconclusive, and version B used 54% more tokens.](docs/images/before-after.png)

## What this project shows

- **AI evaluation:** a paired A/B experiment on tool calling, with separate tuning and test tasks and bootstrap confidence intervals.
- **Python:** a command-line program with the official MCP SDK and SQLite. It respects rate limits and resumes where it stopped.
- **Frontend:** a React and TypeScript page with its own design system, responsive and with light and dark modes.
- **Quality:** pytest and Playwright tests. GitHub Actions checks the page on every pull request and publishes it.

## What makes it different

Other tools measure how often a model calls the right tool. toolverdict measures whether **your change** made a difference, and says "inconclusive" when the data cannot tell.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/drawers-dark.png">
  <img align="right" width="220" src="docs/images/drawers-light.png" alt="A cabinet of drawers with nearly identical labels, one of them slightly open">
</picture>

A model chooses a tool the way you would choose one of these drawers: by reading the label. A better label can help, but a longer one also costs tokens in every request, and it can pull the model to the wrong drawer.

- **Paired:** each task is compared with itself, A against B.
- **Honest margin of error:** a 95% interval from resampling the tasks. If it includes zero, the verdict is inconclusive. So it is with fewer than 40 test tasks.
- **Separate groups:** you improve the descriptions with the tuning tasks, and only the test tasks count for the verdict.
- **Safe:** the tool a model chooses is never executed, only recorded.

## The study: was an official rewrite better?

The maintainers of the [MCP filesystem server](https://github.com/modelcontextprotocol/servers) rewrote its tool descriptions. We compared the texts of release 1.0.0 (A) with those of release 2.6.0 (B), on the same 14 tools, with 80 test tasks and 3 repetitions: 960 answers from two local models.

| Model | Right tool, A | Right tool, B | Difference (95% interval) | Tokens | Verdict |
|---|---|---|---|---|---|
| `qwen3:8b` | 94.2% | 95.8% | +1.7 points (-0.8 to +4.6) | +53.8% | Inconclusive |
| `qwen3:1.7b` | 82.5% | 79.6% | -2.9 points (-10.0 to +4.2) | +53.0% | Inconclusive |

The study did not show that the rewrite helps these models choose the right tool, and it used about 53% more tokens. Inconclusive does not mean equal: a small gain or loss is still possible.

Every raw answer is in [`studies/filesystem/results.db`](studies/filesystem).

## Run it

The commands are the same on Windows, macOS and Linux, except where noted. You need [Git](https://git-scm.com) and [uv](https://docs.astral.sh/uv/), which also installs Python.

Install uv on Windows (PowerShell):

```powershell
winget install --id=astral-sh.uv -e
```

Install uv on macOS or Linux:

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

Open a new terminal and get the project:

```bash
git clone https://github.com/Zeroum2345/mcp-tester
```

```bash
cd mcp-tester
```

**See the study's report**, recalculated from the raw answers, with no model and no key:

```bash
uv run toolverdict report studies/filesystem/experiment.toml --db studies/filesystem/results.db
```

**Try a full run** with a simulated model, in a few seconds. It shows how the program works and says nothing about real models:

```bash
uv run toolverdict run examples/issue_tracker/experiment.toml
```

**Open the before-and-after screen** with the study's result. It needs [Node](https://nodejs.org) 22.12 or newer:

```bash
cd web
```

```bash
npm ci
```

```bash
npm run dev
```

If PowerShell says that running scripts is disabled, use `npm.cmd` instead of `npm`.

**Run the tests**, from the project's folder:

```bash
uv run pytest
```

The screen has its own browser tests. In the `web` folder, after `npm ci`:

```bash
npx playwright install chromium
```

```bash
npm test
```

## Repeat the study

It takes about 40 minutes on an RTX 5070 with 12 GB. Install [Ollama](https://ollama.com) and quit it if it is open. Then start it with a larger context, because the default can cut long prompts.

Windows (PowerShell):

```powershell
$env:OLLAMA_CONTEXT_LENGTH=8192; ollama serve
```

macOS or Linux:

```bash
OLLAMA_CONTEXT_LENGTH=8192 ollama serve
```

In another terminal, in the project's folder:

```bash
ollama pull qwen3:8b
```

```bash
ollama pull qwen3:1.7b
```

```bash
uv run toolverdict run studies/filesystem/experiment.toml
```

New answers go to `toolverdict.db`, so the published ones stay as they are. If it stops halfway, run the same command: it continues without repeating calls. Your numbers will vary a little, because models do not always answer the same way.

## Test your own server

1. Copy the folder `examples/issue_tracker` and delete its `tools.json` and `server.py`.
2. In `experiment.toml`, describe A and B, set your server and choose the models. The command in `[server]` runs on your machine, so only use a server you trust.
3. Import the tools with `uv run toolverdict import <folder>/experiment.toml`. This is the only step that talks to the server.
4. Write the requests and the right calls in `tasks.toml`, with at least 40 in the `test` group and some that need no tool.
5. Write the new descriptions in `version_b.toml`. Your server is not changed.
6. Improve version B with `run <folder>/experiment.toml --group tuning`. When it is ready, run it once without `--group` to get the verdict.
7. To see it on the screen, use `uv run toolverdict export <folder>/experiment.toml --out web/public/result.json`.

Any API compatible with OpenAI's works. For one that needs a key, copy `.env.example` to `.env`, fill in the key and use `uv run --env-file .env toolverdict run ...`. Before any call, the program shows how many it will make and an estimate of tokens.

## Limitations

- The study covers one server, two small models from the same family and one request per task. It says nothing about larger models or longer conversations.
- It tests the texts of release 2.6.0, not the whole release: the tools and parameters are those of 1.0.0.
- `qwen3:8b` was already right 94.2% of the time with A, so there was little room to improve.
- An AI wrote the test tasks after seeing both versions, and one person reviewed them. The balance between tools does not follow real usage.
- The interval treats the tasks as a random sample, and each extra model raises the chance of a wrong verdict by luck.
- The program has run on Windows and Linux with real or simulated models. macOS and Groq have not been tested yet.

## How I built it with AI

I defined the question, the experiment rules and the security rules, chose among the options at each stage, and approved the test tasks before any test call. Claude Code researched the options, wrote the code, the tests and the test tasks, and proposed the designs.

[`docs/decisions.md`](docs/decisions.md) records each decision, the alternatives, who did what and where the AI got it wrong. Related research: [a study of 856 tools from 103 MCP servers](https://arxiv.org/abs/2602.14878) about problems in tool descriptions.

## License

[MIT](LICENSE). The tool names and descriptions in `studies/filesystem` come from the [MCP servers](https://github.com/modelcontextprotocol/servers) project and keep [their own license](studies/filesystem/LICENSE-mcp-servers).
