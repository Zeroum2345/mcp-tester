import { type CSSProperties, Fragment, type ReactNode, useEffect, useRef, useState } from "react";
import type { Answer, Both, Model, Result, Row, Totals, Version } from "./result";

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
      {result.models.map((model, i) => (
        <ModelResult key={i} model={model} result={result} id={`m${i}`}>
          {i === 0 && (
            <header>
              <p className="brand">toolverdict</p>
              {result.models.some((m) => m.simulated) && (
                <p className="notice" role="note">
                  <strong>Simulated data.</strong> A fake model wrote these answers. They say
                  nothing about real models.
                </p>
              )}
              <h1>Did the new tool descriptions help?</h1>
            </header>
          )}
        </ModelResult>
      ))}
      {result.models.length > 1 && (
        <p className="wrap">
          Each extra model raises the chance that one of the verdicts is wrong by luck.
        </p>
      )}
      <Changes result={result} />
      <section className="wrap">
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

function ModelResult(props: { model: Model; result: Result; id: string; children: ReactNode }) {
  const { model, result, id, children } = props;
  const worse = model.rows.filter((r) => r.diff < 0);
  return (
    <article aria-labelledby={id}>
      <div className={`field ${model.verdict}`}>
        <div className="wrap">
          {children}
          <h2 className="verdict" id={id}>
            {HEADLINES[model.verdict]}
          </h2>
          <div className="finding">
            <p>
              <Explanation model={model} result={result} />
            </p>
            <p>
              Model: <strong>{model.id}</strong>
              {model.errors > 0 &&
                `. ${model.errors} ${model.errors === 1 ? "call" : "calls"} still without an answer because the provider failed. Run the experiment again to fill the gap.`}
            </p>
          </div>
        </div>
      </div>
      {model.versions && (
        <div className="wrap">
          <BeforeAfter model={model} versions={model.versions} result={result} />
          <Difference model={model} repetitions={result.repetitions} />
          <section>
            <h3>{worse.length ? `${tasks(worse.length)} got worse` : "No task got worse"}</h3>
            <TaskList rows={worse} firstOpen />
            <Group title="Improved" rows={model.rows.filter((r) => r.diff > 0)} />
            <Group title="No change" rows={model.rows.filter((r) => r.diff === 0)} />
          </section>
          <Comparison a={model.versions.A} b={model.versions.B} />
        </div>
      )}
    </article>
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

const side = (n: number) => (n < 0 ? "worse" : n > 0 ? "better" : "same");

/** The same squares under A and under B: each one slides to how often its task was right. */
function BeforeAfter(props: { model: Model; versions: Both<Totals>; result: Result }) {
  const { model, versions, result } = props;
  const { repetitions } = result;
  const [version, setVersion] = useState<Version>(() =>
    matchMedia("(prefers-reduced-motion: reduce)").matches ? "B" : "A",
  );
  const [picked, setPicked] = useState<Row | null>(null);
  const figure = useRef<HTMLElement>(null);
  const touched = useRef(false);

  // Play the change once, when the squares come into view, unless the reader chose first.
  useEffect(() => {
    let timer = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        timer = window.setTimeout(() => touched.current || setVersion("B"), 1100);
      },
      { threshold: 0.4 },
    );
    observer.observe(figure.current!);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  const columns = repetitions + 1;
  // Squares that move go on top of the ones that stay.
  const rows = [...model.rows].sort((x, y) => Math.abs(x.diff) - Math.abs(y.diff));
  const place = (v: Version) => {
    const height = Array<number>(columns).fill(0);
    const spots = rows.map((r) => {
      const column = Math.round(r.rate[v] * repetitions);
      return { column, index: height[column]++ };
    });
    return { spots, tallest: Math.max(...height) };
  };
  const places = { A: place("A"), B: place("B") };
  const size = {
    "--columns": columns,
    "--tallest": Math.max(places.A.tallest, places.B.tallest),
    "--wide": Math.round(28 / columns),
    "--narrow": Math.max(2, Math.round(15 / columns)),
  } as CSSProperties;

  return (
    <section className="before-after">
      <h3>The same {rows.length} tasks, before and after</h3>
      <p className="lead">
        An AI model picks a tool by reading its description. Every task ran {times(repetitions)}{" "}
        with each version. Each square is one task, and it moves right when the model picks the
        right tool more often.
      </p>
      <div className="switch" role="group" aria-label="Version shown">
        {VERSIONS.map((v) => (
          <button
            key={v}
            type="button"
            aria-pressed={version === v}
            onClick={() => {
              touched.current = true;
              setVersion(v);
            }}
          >
            <span>{NAMES[v]}</span>
            <strong>{percent(versions[v].tool)}</strong>
            <span>right tool</span>
          </button>
        ))}
      </div>
      <figure ref={figure}>
        <div
          className="stage"
          role="img"
          aria-label={`The model picked the right tool in ${percent(versions.A.tool)} of the runs with A and ${percent(versions.B.tool)} with B. Every task is listed below.`}
        >
          <div className="dots" style={size}>
            {rows.map((r, i) => {
              const { column, index } = places[version].spots[i];
              return (
                <button
                  key={r.id}
                  type="button"
                  tabIndex={-1}
                  title={r.prompt}
                  className={`dot ${side(r.diff)} ${picked === r ? "on" : ""}`}
                  style={{ "--column": column, "--index": index } as CSSProperties}
                  onClick={() => setPicked(r)}
                />
              );
            })}
          </div>
          <div className="scale">
            {Array.from({ length: columns }, (_, n) => (
              <span key={n}>
                {n} of {repetitions}
              </span>
            ))}
          </div>
        </div>
        <figcaption>
          <Key />
          Right answers per task. Pick a square to read what the model did.
        </figcaption>
      </figure>
      <Picked row={picked} />
    </section>
  );
}

function Key() {
  return (
    <span className="key">
      <span className="worse">Got worse</span>
      <span className="same">No change</span>
      <span className="better">Improved</span>
    </span>
  );
}

function Picked({ row }: { row: Row | null }) {
  if (!row) return null;
  return (
    <div className="picked">
      <p className="picked-prompt">{row.prompt}</p>
      <Answers row={row} />
    </div>
  );
}

/** One square per task, placed by B minus A, on the same scale as the margin of error. */
function Difference({ model, repetitions }: { model: Model; repetitions: number }) {
  const [picked, setPicked] = useState<Row | null>(null);
  const columns = Array.from({ length: 2 * repetitions + 1 }, (_, i) => i - repetitions);
  const position = (diff: number) =>
    `${((diff * repetitions + repetitions + 0.5) / columns.length) * 100}%`;
  const count = (name: string) => model.rows.filter((r) => side(r.diff) === name).length;
  const [low, high, diff] = [model.low!, model.high!, model.diff!];
  const reading = low > 0 ? "stays above zero" : high < 0 ? "stays below zero" : "includes zero";

  return (
    <section>
      <h3>The margin of error {reading}</h3>
      <p className="lead">
        Squares now show how many points each task gained or lost with B. The bar is the average,{" "}
        {points(diff)}, with its margin of error, {points(low)} to {points(high)}. A verdict needs
        the whole bar on one side of the dashed line.
      </p>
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
                        title={r.prompt}
                        className={picked === r ? "square on" : "square"}
                        onClick={() => setPicked(r)}
                      />
                    ))}
                </div>
                <span className="tick">{signed((n / repetitions) * 100, 0)}</span>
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
      </figure>
      <Picked row={picked} />
    </section>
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
  const extra = Math.round((b.tokens / a.tokens - 1) * 100);
  return (
    <section>
      <h3>
        {!Number.isFinite(extra) || extra === 0
          ? "Both versions used about the same tokens"
          : `Version B used ${Math.abs(extra)}% ${extra > 0 ? "more" : "fewer"} tokens`}
      </h3>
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
    </section>
  );
}

const biggestFirst = (rows: Row[]) =>
  [...rows].sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));

function Group({ title, rows }: { title: string; rows: Row[] }) {
  if (!rows.length) return null;
  return (
    <details className="group">
      <summary>
        {title}: {tasks(rows.length)}
      </summary>
      <TaskList rows={rows} />
    </details>
  );
}

function TaskList({ rows, firstOpen }: { rows: Row[]; firstOpen?: boolean }) {
  return biggestFirst(rows).map((row, i) => (
    <details key={row.id} className="task" open={firstOpen && i === 0}>
      <summary>
        <span className="prompt">{row.prompt}</span>
        <span className="rates">
          {percent(row.rate.A)} to {percent(row.rate.B)} right
        </span>
      </summary>
      <Answers row={row} />
    </details>
  ));
}

function Answers({ row }: { row: Row }) {
  return (
    <>
      <p>Expected: {row.expected === "none" ? "no tool" : <code>{row.expected}</code>}</p>
      <div className="pair">
        {VERSIONS.map((v) => (
          <div key={v}>
            <h4>
              {NAMES[v]}: {percent(row.rate[v])} right
            </h4>
            <ol>
              {row.answers[v].map((answer, i) => (
                <AnswerItem key={i} answer={answer} />
              ))}
            </ol>
          </div>
        ))}
      </div>
    </>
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
  const [first, rest] = [result.changes.slice(0, 3), result.changes.slice(3)];
  return (
    <section className="wrap">
      <h2>What changed in the descriptions</h2>
      <ChangeList changes={first} />
      {rest.length > 0 && (
        <details className="group">
          <summary>{rest.length} more changes</summary>
          <ChangeList changes={rest} />
        </details>
      )}
    </section>
  );
}

function ChangeList({ changes }: { changes: Result["changes"] }) {
  return (
    <dl className="changes">
      {changes.map((change) => (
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
  );
}
