import { Fragment, useState } from "react";
import type { Answer, Model, Result, Row, Totals, Version } from "./result";

const VERSIONS: Version[] = ["A", "B"];
const NAMES = { A: "A, current", B: "B, new" };
const HEADLINES = { improved: "Improved", worse: "Got worse", inconclusive: "Inconclusive" };

const percent = (n: number) => `${Math.round(n * 100)}%`;
const signed = (n: number, digits: number) => {
  const size = Math.abs(n).toFixed(digits);
  return `${Number(size) === 0 ? "" : n > 0 ? "+" : "−"}${size}`;
};
const points = (n: number) => signed(n * 100, 1);
const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;
const times = (n: number) => (n === 1 ? "once" : `${n} times`);

export function App({ result }: { result: Result }) {
  const date = new Date(result.last_call * 1000).toLocaleDateString("en", { dateStyle: "long" });
  return (
    <main>
      <header>
        <p className="brand">toolverdict</p>
        <h1>Did the new tool descriptions help?</h1>
        <p className="lead">
          An AI model picks a tool by reading its description. Each model got the same{" "}
          {result.test_tasks} requests {times(result.repetitions)} with the current descriptions (A)
          and {times(result.repetitions)} with the new ones (B).
        </p>
      </header>
      {result.models.some((m) => m.simulated) && (
        <p className="notice" role="note">
          <strong>Simulated data.</strong> A fake model wrote these answers to show how the page
          works. They say nothing about real models.
        </p>
      )}
      {result.models.map((model, i) => (
        <ModelResult key={i} model={model} result={result} prefix={`m${i}`} />
      ))}
      {result.models.length > 1 && (
        <p>Each extra model raises the chance that one of the verdicts is wrong by luck.</p>
      )}
      <Changes result={result} />
      <section>
        <h2>How the verdict is decided</h2>
        <ul className="rules">
          <li>
            The {tasks(result.tuning_tasks)} used to write version B are kept apart. Only the{" "}
            {result.test_tasks} test tasks count here.
          </li>
          <li>
            Each task is compared with itself, A against B. Repeating a task does not count as more
            evidence.
          </li>
          <li>
            The margin of error is a 95% interval. If it includes zero, or if there are fewer than{" "}
            {result.min_tasks} test tasks, the result is inconclusive.
          </li>
          <li>Provider failures are retried and never count as wrong answers.</li>
          <li>No tool is ever executed. Only the model's choice is recorded.</li>
        </ul>
        <p className="quiet">
          Experiment {result.experiment}, last call on {date}.
        </p>
      </section>
    </main>
  );
}

function ModelResult(props: { model: Model; result: Result; prefix: string }) {
  const { model, result, prefix } = props;
  const [open, setOpen] = useState<Set<string>>(() => {
    const worst = biggestFirst(model.rows.filter((r) => r.diff < 0))[0];
    return new Set(worst && [worst.id]);
  });
  const toggle = (id: string, show: boolean) =>
    setOpen((old) => {
      const next = new Set(old);
      if (show) next.add(id);
      else next.delete(id);
      return next;
    });
  const reveal = (row: Row) => {
    toggle(row.id, true);
    const element = document.getElementById(`${prefix}-${row.id}`)!;
    element.closest<HTMLDetailsElement>("details.group")!.open = true;
    element.scrollIntoView({ block: "center" });
    element.querySelector("summary")!.focus({ preventScroll: true });
  };

  return (
    <section className={`model ${model.verdict}`} aria-labelledby={`${prefix}-verdict`}>
      <p className="model-name">{model.id}</p>
      <h2 className="verdict" id={`${prefix}-verdict`}>
        {HEADLINES[model.verdict]}
      </h2>
      <p className="lead">
        <Explanation model={model} result={result} />
      </p>
      {model.errors > 0 && (
        <p>
          {model.errors} {model.errors === 1 ? "call" : "calls"} still without an answer because the
          provider failed. Run the experiment again to fill the gap.
        </p>
      )}
      {model.versions && (
        <>
          <Plot model={model} repetitions={result.repetitions} onPick={reveal} />
          <Comparison a={model.versions.A} b={model.versions.B} />
          <h3>Every task, answer by answer</h3>
          <Group title="Got worse" rows={model.rows.filter((r) => r.diff < 0)} initiallyOpen
            {...{ prefix, open, toggle }} />
          <Group title="Improved" rows={model.rows.filter((r) => r.diff > 0)}
            {...{ prefix, open, toggle }} />
          <Group title="No change" rows={model.rows.filter((r) => r.diff === 0)}
            {...{ prefix, open, toggle }} />
        </>
      )}
    </section>
  );
}

function Explanation({ model, result }: { model: Model; result: Result }) {
  const { diff, low, high, rows } = model;
  if (diff === null || low === null || high === null)
    return <>No task has all its answers in both versions yet, so there is nothing to compare.</>;
  const partial = rows.length < result.test_tasks;
  const change =
    Math.abs(diff) < 0.0005
      ? "the model picked the right tool as often as before"
      : `the model picked the right tool ${Math.abs(diff * 100).toFixed(1)} percentage points ${diff > 0 ? "more" : "less"} often`;
  return (
    <>
      {partial && `So far, in ${rows.length} of ${result.test_tasks} tasks: `}
      {partial ? "with" : "With"} the new descriptions, {change}. The margin of error goes from{" "}
      {points(low)} to {points(high)}
      {model.verdict !== "inconclusive" &&
        `, so luck alone is an unlikely explanation`}
      .{model.reason && ` This is not enough to decide: ${model.reason}.`}
    </>
  );
}

/** One square per test task. Column = difference between B and A; same scale as the interval. */
function Plot(props: { model: Model; repetitions: number; onPick: (row: Row) => void }) {
  const { model, repetitions, onPick } = props;
  const [hover, setHover] = useState<Row | null>(null);
  const columns = Array.from({ length: 2 * repetitions + 1 }, (_, i) => i - repetitions);
  const position = (diff: number) =>
    `${((diff * repetitions + repetitions + 0.5) / columns.length) * 100}%`;
  const side = (n: number) => (n < 0 ? "worse" : n > 0 ? "better" : "same");
  const count = (name: string) =>
    model.rows.filter((r) => side(Math.round(r.diff * repetitions)) === name).length;
  const [low, high, diff] = [model.low!, model.high!, model.diff!];

  return (
    <figure>
      <div className="sides" aria-hidden="true">
        <span>{count("worse")} worse</span>
        <span>{count("same")} the same</span>
        <span>{count("better")} better</span>
      </div>
      <div
        className="plot"
        role="img"
        aria-label={`${tasks(count("worse"))} got worse, ${count("same")} stayed the same and ${count("better")} improved. Average difference ${points(diff)} points, margin of error from ${points(low)} to ${points(high)}. Every task is listed below.`}
        onPointerLeave={() => setHover(null)}
      >
        <div className="columns">
          {columns.map((n) => (
            <div key={n} className={`column ${side(n)}`}>
              <div className="stack">
                {model.rows
                  .filter((r) => Math.round(r.diff * repetitions) === n)
                  .map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      tabIndex={-1}
                      className={hover === r ? "square on" : "square"}
                      onPointerEnter={() => setHover(r)}
                      onClick={() => onPick(r)}
                    />
                  ))}
              </div>
              <span className="tick">
                {signed((n / repetitions) * 100, 0)}
              </span>
            </div>
          ))}
        </div>
        <div className="interval">
          <i className="zero" style={{ left: position(0) }} />
          <i
            className="range"
            style={{ left: position(low), right: `calc(100% - ${position(high)})` }}
          />
          <i className="mean" style={{ left: position(diff) }} />
        </div>
      </div>
      <figcaption>
        {hover ? (
          <>
            <strong>
              {percent(hover.rate.A)} right with A, {percent(hover.rate.B)} with B.
            </strong>{" "}
            “{hover.prompt}”
          </>
        ) : (
          <>
            Each square is one task, placed by how many points it gained or lost with B. The bar is
            the average with its margin of error. Pick a square to read the answers.
          </>
        )}
      </figcaption>
    </figure>
  );
}

function Comparison({ a, b }: { a: Totals; b: Totals }) {
  const relative = (x: number, y: number) => (x ? `${points(y / x - 1)}%` : "");
  const money = (n: number) => `$${n.toFixed(4)}`;
  const rows: [string, string, string, string][] = [
    ["Right tool", percent(a.tool), percent(b.tool), `${points(b.tool - a.tool)} pts`],
  ];
  if (a.args !== null && b.args !== null)
    rows.push(["Right arguments, when a tool is needed", percent(a.args), percent(b.args), `${points(b.args - a.args)} pts`]);
  rows.push(
    ["Unwanted calls", `${a.extra}`, `${b.extra}`, signed(b.extra - a.extra, 0)],
    ["Broken or cut-off answers", `${a.invalid}`, `${b.invalid}`, signed(b.invalid - a.invalid, 0)],
  );
  if (a.cost !== null && b.cost !== null)
    rows.push(["Estimated cost", money(a.cost), money(b.cost), relative(a.cost, b.cost)]);
  rows.push(
    ["Tokens", a.tokens.toLocaleString("en"), b.tokens.toLocaleString("en"), relative(a.tokens, b.tokens)],
    ["Median time", `${a.seconds.toFixed(2)} s`, `${b.seconds.toFixed(2)} s`, `${signed(b.seconds - a.seconds, 2)} s`],
  );
  return (
    <table>
      <caption>Only the first row decides the verdict. The others are context.</caption>
      <thead>
        <tr>
          <td />
          <th scope="col">A, current</th>
          <th scope="col">B, new</th>
          <th scope="col">Change</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, ...cells]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            {cells.map((cell, i) => (
              <td key={i}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const biggestFirst = (rows: Row[]) =>
  [...rows].sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));

function Group(props: {
  title: string;
  rows: Row[];
  prefix: string;
  open: Set<string>;
  toggle: (id: string, show: boolean) => void;
  initiallyOpen?: boolean;
}) {
  const { title, rows, prefix, open, toggle, initiallyOpen } = props;
  if (!rows.length) return <p className="empty">{title}: no tasks</p>;
  return (
    <details className="group" open={initiallyOpen}>
      <summary>
        {title}: {tasks(rows.length)}
      </summary>
      {biggestFirst(rows).map((row) => (
        <details
          key={row.id}
          id={`${prefix}-${row.id}`}
          className="task"
          open={open.has(row.id)}
          onToggle={(e) => toggle(row.id, e.currentTarget.open)}
        >
          <summary>
            <span className="prompt">{row.prompt}</span>
            <span className="rates">
              {percent(row.rate.A)} to {percent(row.rate.B)} right
            </span>
          </summary>
          <p>
            Expected: {row.expected === "none" ? "no tool" : <code>{row.expected}</code>}
          </p>
          <div className="pair">
            {VERSIONS.map((v) => (
              <div key={v}>
                <h4>{NAMES[v]}</h4>
                <ol>
                  {row.answers[v].map((answer, i) => (
                    <AnswerItem key={i} answer={answer} />
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </details>
      ))}
    </details>
  );
}

function AnswerItem({ answer }: { answer: Answer }) {
  return (
    <li>
      <span className={answer.right ? "right" : "wrong"}>{answer.right ? "Right" : "Wrong"}</span>
      {answer.invalid && <p>The answer was malformed or cut off.</p>}
      {!answer.invalid && !answer.calls.length && <p>Called no tool.</p>}
      {answer.calls.map((call, i) => (
        <pre key={i}>
          {call.tool}
          {call.args === null
            ? "\n  (unreadable arguments)"
            : Object.entries(call.args).map(([k, v]) => `\n  ${k}: ${JSON.stringify(v)}`)}
        </pre>
      ))}
      {answer.text && <p>“{answer.text}”</p>}
    </li>
  );
}

function Changes({ result }: { result: Result }) {
  return (
    <section>
      <h2>What changed in the descriptions</h2>
      <dl className="changes">
        {result.changes.map((change) => (
          <Fragment key={change.where}>
            <dt>
              <code>{change.where}</code>
            </dt>
            <dd className="pair">
              <div>
                <h4>{NAMES.A}</h4>
                <p>{change.a || "(no description)"}</p>
              </div>
              <div>
                <h4>{NAMES.B}</h4>
                <p>{change.b || "(no description)"}</p>
              </div>
            </dd>
          </Fragment>
        ))}
      </dl>
    </section>
  );
}
