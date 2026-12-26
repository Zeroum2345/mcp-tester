# Decisions

## Stage 1: command-line core (2026-12-26)

| Decision | Alternatives | Reason |
|---|---|---|
| API last, after the study and the demo | API in stage 2 | The demo is static and the screen can read a JSON file. Cost: the project shows no FastAPI until then. |
| At least 40 test tasks | 20 | In a simulation with no real difference, the verdict was wrong about 10% of the time with 20 tasks and 6% with 40. The target is 5%. |
| Missing data always gives "inconclusive" | A verdict from complete tasks only | Avoids deciding halfway through a run, or with tasks missing from only one side. |
| A malformed call (`tool_use_failed`) and a cut-off answer count as model mistakes | Treat them as provider failures | Retrying would hide a drop caused by the description. |
| Tools are imported into `tools.json` | Read them from the server on every run | The study can be repeated without the server, and a run has no MCP connection, so it cannot call a tool. |
| Version B changes only descriptions, of tools and of parameters | Allow schema changes | Otherwise the cause of a difference is unknown. |
| Context size is required for each model | Use the default | Ollama uses 4k tokens under 24 GB of VRAM and truncates by default, which would hurt only the longer version. |
| Temperature 0.7, with the seed equal to the repetition and shared by A and B | Temperature 0 | With 0 and a fixed seed, repetitions tend to be identical. |
| Limits, prices and models are not part of the experiment's identity | Hash everything | Fixing a limit or adding a model does not repeat calls. |
| Everything in the repository is in English | Portuguese messages and docs | Marcus asked for it before the first push. |

**Minimum-task simulation:** 400 experiments per size, 3 repetitions, 70% base accuracy, 500 bootstrap resamples. These are estimates that depend on those assumptions. With a real 10-point improvement, 40 tasks detect it about 41% of the time and 80 tasks about 66%.

**Dependencies:** `mcp` (official SDK), `httpx2` (calls to the models) and `pydantic` (file validation). The last two already come with `mcp`. `pytest` is for tests only.

### Who did what

- **Marcus:** defined what sets the project apart, the experiment rules and the security rules; turned on the mode that questions scope; approved the lean plan with the API last; asked for detailed documentation and for everything in English before the push.
- **AI:** researched the documentation and the competitors, simulated the minimum number of tasks, proposed the changes above, and wrote the code, the tests, the example and the documents.
- **Where the AI got it wrong:** the first plan had three tables and nine files; the review cut it to two tables and six files. On the first run, the progress counter flooded the output outside a terminal, which was fixed. The first version had its messages, example and documents in Portuguese and had to be translated.

### Skills and agents

- `grill-with-docs`: raised the questions that changed the minimum number of tasks and the handling of malformed calls.
- `ponytail` (ultra): cut the plan and postponed the API.
- `research-codebase`: produced the code documentation in `research/`.
- Page-reading agents: helped with the SDK and the competitors; they could not open Groq, Ollama or arXiv, which the session's network blocked. Ollama's documentation was read on GitHub.

## Stage 2: before-and-after screen (2026-12-26)

| Decision | Alternatives | Reason |
|---|---|---|
| Static page that reads a `result.json` written by `toolverdict export` | FastAPI backend | The same build serves local use and the public demo, with no server and no keys. |
| One square per task, on the same scale as the margin of error | Bar chart of A and B averages | The task is the statistical unit, so the picture shows the evidence itself and the tasks that got worse. |
| Partial results stay visible, marked "So far" and inconclusive | Hide them until the run ends | Hiding would leave the user guessing. The risk is reading too much into them early. |
| Blue for better and orange for worse | Green and red | Easier to tell apart with color blindness. Position and text carry the same information. |
| Tuning tasks are counted on the page but not exported | Export everything | Only test tasks support the verdict. |

**Dependencies:** `react`, `react-dom`, `vite` and `typescript` (chosen stack, plus the React types), and the Atkinson Hyperlegible Next font, bundled so the page loads nothing from other sites. No chart library: the plot is HTML and CSS.

### Who did what

- **Marcus:** asked to start the screen.
- **AI:** designed and wrote the screen and the export, and checked it in a browser at desktop and phone widths, in light and dark mode.
- **Where the AI got it wrong:** a long text without spaces broke the page width, and the first orange was slightly below the 4.5 contrast minimum. The browser checks caught both, and they were fixed.

### Skills

- `frontend-design`: pushed for one memorable element, the plot, and a quiet page around it.
- `dataviz`: supplied the color checks and the rule that every value in the plot must also be readable as text.

## Stage 3: real study, preparation (2026-12-26)

| Decision | Alternatives | Reason |
|---|---|---|
| Study the official filesystem server | git, memory, Notion, MongoDB, Todoist, Playwright | Similar tools, no key needed, and anyone understands "read a file". Notion, MongoDB and Todoist use over 13k tokens per call; Playwright needs several steps. |
| Pin release 1.0.0 as version A | Release 2.6.0 | 2.6.0 already has rewritten descriptions and twice the tokens, about 4,200 to 5,700 per call. |
| Version B is the maintainers' own rewrite, from release 2.6.0 | A version B written by the AI | It is a real change that nobody on this project wrote, so the result cannot be tuned in our favor. |
| Pilot with 17 tuning tasks and 2 repetitions, 68 calls per model | Write all the test tasks first | If version A is already right about 90% of the time or more, there is little left to improve and the study would likely be inconclusive. |
| Choosing the deprecated `read_file` counts as wrong | Accept both | The server itself says to use `read_text_file`. |

**Limits of this version B:** the 14 tools keep the schema of 1.0.0. The part of `directory_tree` about `depth`, a parameter 1.0.0 does not have, was left out, and so were the texts nested inside the `edits` of `edit_file`. The result will speak about the texts, not about release 2.6.0 as a whole.

### Who did what

- **Marcus:** approved the filesystem server and, after the correction below, the maintainers' rewrite as version B; asked for every decision to be documented, in English.
- **AI:** measured the candidates, wrote the pilot tasks and built version B from the two releases.
- **Where the AI got it wrong:** the comparison Marcus approved used filesystem 1.0.0, memory 1.0.0 and Todoist 11.0.0, not their current releases. On the session's Node 22, npm had installed older releases, because the current ones require Node 24. The AI noticed when pinning the version and measured again.

## Stage 2 revisited: a stronger screen (2026-12-26)

Marcus asked to update the frontend before running the pilot, and to make it striking.

| Decision | Alternatives | Reason |
|---|---|---|
| The verdict fills the first screen, on a field in its own color | Keep it as a colored word on a white page | The answer must be readable in seconds, and good and bad results get the same emphasis. |
| Squares slide from their place under A to their place under B | Two static charts | The before and after is what sets the project apart, so the page shows it happening. It plays once, and the reader can switch versions. |
| The margin-of-error plot stays, as a second step | Replace it with the moving squares | The movement shows what changed; only the interval supports the verdict. |
| Picking a square opens its answers under the plot | Scroll down to the task list | The reader keeps their place. The list still holds every task, for keyboard and screen readers. |
| Tasks that got worse are listed before the ones that improved | One list for all | Hiding a regression would weaken the proof. |
| No new dependency | An animation library | CSS moves the squares. With reduced motion, the page starts on B without animation. |

- **AI:** redesigned the screen and checked it in a browser, at desktop and phone widths, in light and dark mode, for every verdict and for missing data.
- **Where the AI got it wrong:** on phones, the table first broke words in the middle. The screenshots showed it, and it was fixed.
- **Skill:** `design-taste-frontend` suggested opening the answer next to its source, which replaced the jump down the page. Its suggested font was not used, to keep the page's identity.

### Charts (2026-12-26)

Marcus asked where animation and richer design would fit, above all in the charts, and approved the improvements below.

| Decision | Alternatives | Reason |
|---|---|---|
| Show the margin of error being built: 400 draws pile up around the average change | A still bar | It is the hardest idea on the page and the one that supports the verdict. The bar itself still comes from the 10,000 draws made in Python. |
| The pile replaces the second chart of squares, on its own zoomed scale | Keep both charts | Two charts of the same squares confused more than they showed. How many tasks improved or got worse moved to the first chart's legend. |
| Outlines mark where each moved task was with A | Only the movement | The change stays readable after the animation ends. |
| Tokens as two still bars; no motion on the verdict or on the answers | Animate everything | Motion is used only where it explains something. |
| No isometric line drawings for data | Hairline figures as charts | Perspective distorts sizes. One is planned as an illustration for the README. |

- **AI:** one block sat alone at zero, which looked like a defect. A check with 200,000 draws matched Python's margin, so the block is chance and the seed was not changed to hide it.
- **Where the AI got it wrong:** the "No change" label was cut off on phones. The screenshots showed it, and it was fixed.
- **Skill:** `hairline-create` was used only to judge whether its style fits; nothing was built with it.

### Pilot 1 (2026-12-26)

Marcus ran it on Windows with `qwen3:8b` on Ollama: 17 tuning tasks, 2 repetitions, 68 calls. It was the first run with a real model.

| | A (1.0.0) | B (2.6.0) |
|---|---|---|
| Right tool | 97.1% | 100.0% |
| Tokens | 65,029 | 98,389 (+51.3%) |

Version A was wrong in 1 of 34 answers, and that one was malformed or cut off. Above the 90% limit set before the run, there is almost nothing left to improve, so this setup does not go to the test stage.

| Decision | Alternatives | Reason |
|---|---|---|
| Second pilot with 24 less literal requests | Change the server now | The first requests nearly named the tool ("Rename", "Find every file"). People ask less directly, and that is where descriptions should matter. |
| Add `qwen3:1.7b` next to `qwen3:8b` | Only the larger model | It shows whether the ceiling comes from the tasks or from the model. |
| Choose the setup by version A's score, never by the difference between A and B | Pick whatever favors B | Otherwise the study would be chosen to confirm its own answer. |

- **Where the AI got it wrong:** its first pilot tasks were too easy to separate the two versions.

### Pilot 2 (2026-12-26)

Marcus ran it on Windows: 24 tuning tasks, 2 repetitions, 96 calls per model.

| Right tool | A (1.0.0) | B (2.6.0) | Change in tokens |
|---|---|---|---|
| `qwen3:8b` | 85.4% | 85.4% | +47.8% |
| `qwen3:1.7b` | 77.1% | 66.7% | +54.4% |

Version A is below the 90% limit in both models, so the setup goes to the test stage. The differences between A and B here are not a verdict, and they were not used to choose anything.

| Decision | Alternatives | Reason |
|---|---|---|
| Keep both models, with one verdict each | Only the one with the larger difference | Choosing by the difference would bias the study. The page warns that every extra model raises the chance of a wrong verdict. |
| 80 test tasks and 3 repetitions, 480 calls per model | 40 tasks, the minimum | More tasks detect smaller changes. Judging by the spread in the pilots, 80 tasks reliably detect a change of about 10 points; a smaller one will probably be inconclusive. |
| 5 tasks for each of the 13 tools in use, and 15 that need no tool | Focus on the tools where B did worse or better | The quota was set before writing, so the pilots could not steer the test. |
| Save the digest of each Ollama model | Save only the name | A name can point to different weights later. |
| Publish the study's database in the repository | Only the final numbers | Anyone can check every raw answer. It holds no keys. |

**Known limits:** the AI wrote the test tasks after seeing both pilots and both versions of the descriptions, and one person reviews them. The balance between tools does not follow real usage.

- **Marcus:** approved the 80 test tasks without changes, before any test call. The AI had pointed out three that may be ambiguous: `read-many-5`, `none-15` and `access-4`. They stay as they are.

### Result (2026-12-26)

Marcus ran the frozen test group on Windows: 80 tasks, 3 repetitions, 480 calls per model, all 80 tasks complete. Every raw answer is in `studies/filesystem/results.db`. The AI recalculated the report and the page data from it, and both match. The digests of both models were recorded, and no call came near the 8,192-token context (largest: 4,145).

| | A (1.0.0) | B (2.6.0) | Difference, 95% CI | Tokens | Verdict |
|---|---|---|---|---|---|
| `qwen3:8b` | 94.2% | 95.8% | +1.7 points [-0.8; +4.6] | +53.8% | Inconclusive |
| `qwen3:1.7b` | 82.5% | 79.6% | -2.9 points [-10.0; +4.2] | +53.0% | Inconclusive |

**What it supports:** the study did not show that the official rewrite helps these two models choose the right tool, and it used about 53% more tokens. Inconclusive does not mean equal: a small gain or loss is still possible.

**What it does not support:** in `qwen3:1.7b`, four of the five `directory_tree` tasks moved to `list_directory` with B. The description of `directory_tree` is the same in A and B (only its parameters gained text), while the one of `list_directory` was rewritten and now names `directory_tree` for recursive views. This was noticed after the run, so it is a lead for a new experiment, not a conclusion.

| Decision | Alternatives | Reason |
|---|---|---|
| Publish both results as they are | Add tasks, repetitions or models until a verdict appears | Repeating until it "works" would make the margin of error meaningless. |

- **Where the AI got it wrong:** the 90% limit was checked on pilot 2, but the test tasks turned out easier for `qwen3:8b` (94.2% with A, against 85.4%). That left at most 5.8 points to gain, so this model could hardly show an improvement.

## Stage 4: demo and README (2026-12-26)

| Decision | Alternatives | Reason |
|---|---|---|
| The page opens with what A and B are, the change in tokens and a link to the other model | Leave them further down | With real data, a visitor could not tell what was tested, and the clearest finding came last. |
| `about`, an optional text in `experiment.toml` | Write it in the page | The page serves any experiment. The text is not part of the experiment's identity, so the study keeps its id. |
| The demo is the normal build, with the study's `result.json` | A separate demo | One page to maintain, with no server and no keys. |
| README in English and Portuguese, with the same content | English only | Marcus planned both. Code, page and documents stay in English. |
| A drawing of drawers with similar labels, as a still image | An interactive version | GitHub does not run scripts in a README. |
| Publish the demo on GitHub Pages, from `main` | Another static host | It is free for a public repository, and only what reaches `main` is published. |
| MIT license, approved by Marcus | No license | Others may use the code. The MCP servers' texts keep their own license, included next to them. |
| Cite the study of 856 tools without its percentages | Quote them | The session's network blocked the paper, and a search confirmed only its title and size. |

- **Skills:** `hairline-create` made the drawers, and its automatic check approved the frame, both themes and the small size.

**Published on 2026-12-26** at https://zeroum2345.github.io/mcp-tester/. Marcus merged the pull requests and turned on GitHub Pages. At first Pages served the README, because its source was a branch; changing it to GitHub Actions put the page on the air.

**On stand-by, decided by Marcus:** a second study that combines a server with tools that are more alike (first), an intermediate model, and more tasks or repetitions. Everything will be fixed before any test call, and the first study stays published.

## Design system

| Decision | Alternatives | Reason |
|---|---|---|
| Our own small system | The Astryx library with our theme | In a test copy, eight Astryx components took the page from about 76 KB to at least 310 KB compressed, and we found no component there like our two charts. Astryx would make sense for screens full of forms and large tables. |
| Keep the look, add rules | A new visual identity | The screen worked. The problem was consistency: seven fixed text sizes close to each other, 14 spacing values and verdict colors repeated outside the central place. |
| Decisions in `web/src/tokens.css`, pieces in `web/src/components/` | One 572-line file | Each piece can be shown and tested alone. |
| A public page, `design.html`, made of the real components | Storybook, or a document with pictures | It cannot drift from the product, and it adds no tool. |
| Browser tests with Playwright, for development only | Checking by eye | It measures contrast in both themes and opens every state on a computer and a phone width. |

- **Marcus:** asked for a design system that also shows, in a portfolio, how to build good interfaces with AI. Chose our own system over Astryx.
- **AI:** measured Astryx, split the screen, wrote the tokens, the page and the tests, and compared the screen before and after.
- **Where the AI was wrong:** the invisible box of the giant verdict covered the buttons above it, so they could not be clicked on a computer; a test caught it. The dark color samples first showed the light theme, because the build rewrote `light-dark()`; the test passed anyway, and only a screenshot showed it. The test now covers that case.
- **Skills:** `astryx` started the comparison and was not adopted.

### Last redesign of the screen

| Decision | Alternatives | Reason |
|---|---|---|
| Keep the identity, change the composition | A new theme from the Hallmark skill | The colors, the typeface and the giant verdict had just become the design system. What was weak was the order and the use of space. |
| Show the changed text right after the verdict, with the changed words marked | Leave it at the end of the page | It is what the experiment tests, and it helps explain why version B uses more tokens. |
| One page and a model switch that shows both verdicts | One full page per model, stacked | The page went from 10,129 to 4,881 pixels high at 1440 pixels wide. The address (`#m1`) keeps the model. |
| Headings beside their text or chart | Everything in one column | It uses the empty right half and shortens the page. |

- **Marcus:** asked for one last redesign to refine the site.
- **AI:** chose what to keep and what to change, and added a link to the source code, which the page did not have.
- **Skills:** `hallmark` gave the method (what to keep, what to fix) and a checker. Its theme draw and its signature comment in the code were not used.
- **Where the AI was wrong:** until the font loaded, a wider substitute could make the giant word 27 pixels too wide on a phone. It passed on one computer and failed on GitHub, in the last pull request before publishing. A test now forces that case.

### README

- **Marcus:** asked for a better opening and pointed out that the page is not a demo, because it only shows results. The link now says "See the results of the study".
- **AI:** put what the project does and what the study found before the picture, explained in one sentence what MCP servers are for, added the browser tests, and removed a claim that everything works the same on macOS, which has not been tested.
- **Marcus:** asked for a review from a recruiter's point of view and edited both READMEs with the sections on what the project shows and how it was built with AI, drafted by the AI.
- **AI:** cut the first picture down to the verdict, so the text below it appears sooner.
