import type { Answer, Model, Result, Row, Totals } from "./result";

const TIMES = 3;
const CALLS = {
  right: { tool: "read_file", args: { path: "/project/notes.txt" } },
  wrong: { tool: "list_files", args: { path: "/project" } },
};

const answers = (right: number): Answer[] =>
  Array.from({ length: TIMES }, (_, i) => ({
    right: i < right,
    invalid: false,
    calls: [i < right ? CALLS.right : CALLS.wrong],
    text: "",
  }));

const totals = (rows: Row[], version: "A" | "B", tokens: number): Totals => {
  const tool = rows.reduce((sum, r) => sum + r.rate[version], 0) / rows.length;
  const wrong = Math.round((1 - tool) * rows.length * TIMES);
  return { tool, args: tool, extra: wrong, invalid: 0, tokens, cost: null, seconds: 1.2 };
};

/** moves: [right answers with A, right answers with B, how many tasks]. */
function sample(
  verdict: Model["verdict"],
  reason: string | null,
  interval: [number, number],
  moves: [number, number, number][],
  test_tasks = 40,
  errors = 0,
): Result {
  const rows: Row[] = moves
    .flatMap(([a, b, count]) => Array.from({ length: count }, () => [a, b]))
    .map(([a, b], i) => ({
      id: `sample-${i + 1}`,
      prompt: `Sample task ${i + 1}`,
      expected: "read_file",
      rate: { A: a / TIMES, B: b / TIMES },
      diff: (b - a) / TIMES,
      answers: { A: answers(a), B: answers(b) },
    }));
  const compared = rows.length > 0;
  return {
    experiment: "sample",
    about: "",
    last_call: 0,
    repetitions: TIMES,
    test_tasks,
    tuning_tasks: 0,
    min_tasks: 40,
    changes: [],
    models: [
      {
        id: "sample-model",
        simulated: true,
        verdict,
        reason,
        diff: compared ? rows.reduce((sum, r) => sum + r.diff, 0) / rows.length : null,
        low: compared ? interval[0] : null,
        high: compared ? interval[1] : null,
        errors,
        versions: compared
          ? { A: totals(rows, "A", 61_000), B: totals(rows, "B", 84_000) }
          : null,
        rows,
      },
    ],
  };
}

// The margins come from decide() in src/toolverdict/verdict.py, run on these same moves.
export const SAMPLES = {
  Improved: sample("improved", null, [0.108333333, 0.366666667], [
    [3, 3, 22], [0, 3, 6], [1, 3, 5], [2, 3, 3], [0, 0, 2], [3, 1, 1], [3, 2, 1],
  ]),
  "Got worse": sample("worse", null, [-0.308333333, -0.058333333], [
    [3, 3, 24], [3, 0, 5], [3, 1, 4], [3, 2, 3], [0, 0, 2], [1, 3, 2],
  ]),
  "Too close": sample("inconclusive", "the margin of error includes zero", [-0.041666667, 0.075], [
    [3, 3, 28], [2, 3, 5], [3, 2, 4], [0, 1, 2], [1, 0, 1],
  ]),
  "Too few tasks": sample(
    "inconclusive",
    "only 12 test tasks; the minimum is 40",
    [0.305555556, 0.833333333],
    [[0, 3, 6], [3, 3, 5], [1, 3, 1]],
    12,
  ),
  "Missing answers": sample(
    "inconclusive",
    "missing data in 4 of 40 tasks",
    [0.064814815, 0.287037037],
    [[3, 3, 26], [0, 3, 4], [1, 3, 3], [2, 2, 3]],
    40,
    8,
  ),
  "No answers yet": sample("inconclusive", null, [0, 0], [], 40, 240),
};
