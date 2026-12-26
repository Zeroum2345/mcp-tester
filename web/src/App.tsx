import { type CSSProperties, Fragment, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react";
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
        <ModelResult
          key={i}
          model={model}
          result={result}
          id={`m${i}`}
          others={i === 0 ? result.models.slice(1) : []}
        >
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
              {result.about && <p className="about">{result.about}</p>}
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

function ModelResult(props: {
  model: Model;
  result: Result;
  id: string;
  others: Model[];
  children: ReactNode;
}) {
  const { model, result, id, others, children } = props;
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
              {model.versions && <strong> {tokenChange(model.versions)}.</strong>}
            </p>
            <p>
              Model: <strong>{model.id}</strong>
              {model.errors > 0 &&
                `. ${model.errors} ${model.errors === 1 ? "call" : "calls"} still without an answer because the provider failed. Run the experiment again to fill the gap.`}
              {others.map((other, i) => (
                <Fragment key={i}>
                  <br />
                  Also tested:{" "}
                  <a href={`#m${i + 1}`}>
                    {other.id}, {HEADLINES[other.verdict].toLowerCase()}
                  </a>
                </Fragment>
              ))}
            </p>
          </div>
        </div>
      </div>
      {model.versions && (
        <div className="wrap">
          <BeforeAfter model={model} versions={model.versions} result={result} />
          <Margin model={model} repetitions={result.repetitions} />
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

/** True from the moment 40% of the element has been on screen. */
function useSeen(ref: RefObject<HTMLElement | null>) {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        setSeen(true);
      },
      { threshold: 0.4 },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, [ref]);
  return seen;
}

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

  const seen = useSeen(figure);

  // Play the change once, unless the reader chose a version first.
  useEffect(() => {
    if (!seen) return;
    const timer = setTimeout(() => touched.current || setVersion("B"), 1100);
    return () => clearTimeout(timer);
  }, [seen]);

  const columns = repetitions + 1;
  // Squares that move go on top of the ones that stay.
  const rows = [...model.rows].sort((x, y) => Math.abs(x.diff) - Math.abs(y.diff));
  const height = { A: Array<number>(columns).fill(0), B: Array<number>(columns).fill(0) };
  const place = (r: Row, at: Version, stack: Version) => {
    const column = Math.round(r.rate[at] * repetitions);
    return { "--column": column, "--index": height[stack][column]++ } as CSSProperties;
  };
  const spots = rows.map((r) => ({ A: place(r, "A", "A"), B: place(r, "B", "B") }));
  // Outlines stand on top of B's squares, in the column where each moved task was with A.
  const left = rows.filter((r) => r.diff !== 0).map((r) => ({ r, spot: place(r, "A", "B") }));
  const size = {
    "--columns": columns,
    "--tallest": Math.max(...height.A, ...height.B),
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
            {left.map(({ r, spot }) => (
              <i
                key={r.id}
                className={`ghost ${side(r.diff)} ${version === "B" ? "shown" : ""}`}
                style={spot}
              />
            ))}
            {rows.map((r, i) => (
              <button
                key={r.id}
                type="button"
                tabIndex={-1}
                title={r.prompt}
                className={`dot ${side(r.diff)} ${picked === r ? "on" : ""}`}
                style={spots[i][version]}
                onClick={() => setPicked(r)}
              />
            ))}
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
          <span className="key">
            {(["worse", "same", "better"] as const).map((name) => (
              <span key={name} className={name}>
                {rows.filter((r) => side(r.diff) === name).length} {KEY[name]}
              </span>
            ))}
            <span className="was">Where it was with A</span>
          </span>
          Right answers per task. Pick a square to read what the model did.
        </figcaption>
      </figure>
      <Picked row={picked} />
    </section>
  );
}

const KEY = { worse: "got worse", same: "did not change", better: "improved" };

function Picked({ row }: { row: Row | null }) {
  if (!row) return null;
  return (
    <div className="picked">
      <p className="picked-prompt">{row.prompt}</p>
      <Answers row={row} />
    </div>
  );
}

const DRAWS = 400;

/** The draws behind the margin of error, redone here for show; the margin itself is in the file. */
function draw(model: Model, repetitions: number) {
  const n = model.rows.length;
  const unit = 1 / (n * repetitions); // the smallest step the average can take
  const changes = model.rows.map((r) => Math.round(r.diff * repetitions));
  let state = 42; // fixed, so everyone sees the same picture
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const sums = Array.from({ length: DRAWS }, () => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += changes[Math.floor(random() * n)];
    return sum;
  });
  const lowest = Math.min(0, model.low! / unit, ...sums);
  const highest = Math.max(0, model.high! / unit, ...sums);
  const pad = Math.max(3, (highest - lowest) * 0.18);
  const start = Math.floor(lowest - pad);
  const perBin = Math.ceil((highest + pad - start) / 90);
  const bins = Math.ceil((highest + pad - start + 1) / perBin);
  const height = Array<number>(bins).fill(0);
  const dots = sums.map((sum) => {
    const bin = Math.floor((sum - start) / perBin);
    // Half a step of slack, so rounding never fades a block that sits right on the edge.
    const outside = sum < model.low! / unit - 0.5 || sum > model.high! / unit + 0.5;
    return { bin, index: height[bin]++, sum, outside };
  });
  const position = (value: number) => `${((value / unit - start + 0.5) / (bins * perBin)) * 100}%`;
  return { dots, bins, tallest: Math.max(...height), position };
}

/** Where the margin of error comes from: averages of tasks drawn at random pile up around B - A. */
function Margin({ model, repetitions }: { model: Model; repetitions: number }) {
  const { dots, bins, tallest, position } = useMemo(() => draw(model, repetitions), [model, repetitions]);
  const [plays, setPlays] = useState(0);
  const figure = useRef<HTMLElement>(null);
  const seen = useSeen(figure);
  const [low, high, diff] = [model.low!, model.high!, model.diff!];
  const reading = low > 0 ? "stays above zero" : high < 0 ? "stays below zero" : "includes zero";

  return (
    <section>
      <h3>The margin of error {reading}</h3>
      <p className="lead">
        Would other tasks give the same answer? Each block draws {model.rows.length} of these tasks
        at random, with repeats, and marks their average change. The bar holds the middle 95%. A
        verdict needs the whole bar on one side of the dashed line.
      </p>
      <figure ref={figure}>
        <div
          key={plays}
          className={`heap ${seen ? "play" : ""}`}
          role="img"
          aria-label={`Average change ${points(diff)} points, margin of error from ${points(low)} to ${points(high)}. It ${reading}.`}
        >
          <div className="blocks" style={{ "--bins": bins, "--tallest": tallest } as CSSProperties}>
            {dots.map((dot, i) => (
              <i
                key={i}
                className={`${side(dot.sum)} ${dot.outside ? "outside" : ""}`}
                style={
                  {
                    "--bin": dot.bin,
                    "--index": dot.index,
                    animationDelay: `${Math.round(2400 * Math.sqrt(i / DRAWS))}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <div className="interval">
            <i
              className="range"
              style={{ left: position(low), right: `calc(100% - ${position(high)})` }}
            />
            <i className="mean" style={{ left: position(diff) }} />
            <span style={{ left: position(low) }}>{points(low)}</span>
            <span style={{ left: position(high) }}>{points(high)}</span>
          </div>
          <div className="zero" style={{ left: position(0) }}>
            <span>No change</span>
          </div>
        </div>
        <figcaption>
          Average change in percentage points: {points(diff)}. The picture shows {DRAWS} draws; the
          margin was calculated with 10,000. Faded blocks fall outside it.{" "}
          <button type="button" className="replay" onClick={() => setPlays(plays + 1)}>
            Play again
          </button>
        </figcaption>
      </figure>
    </section>
  );
}

function tokenChange({ A, B }: Both<Totals>) {
  const extra = Math.round((B.tokens / A.tokens - 1) * 100);
  return !Number.isFinite(extra) || extra === 0
    ? "Both versions used about the same tokens"
    : `Version B used ${Math.abs(extra)}% ${extra > 0 ? "more" : "fewer"} tokens`;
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
    <section>
      <h3>{tokenChange({ A: a, B: b })}</h3>
      <dl className="bars">
        {VERSIONS.map((v) => {
          const { tokens } = v === "A" ? a : b;
          return (
            <div key={v}>
              <dt>{NAMES[v]}</dt>
              <dd>
                <i style={{ width: `${(tokens / Math.max(a.tokens, b.tokens, 1)) * 100}%` }} />
                {tokens.toLocaleString("en")} tokens
              </dd>
            </div>
          );
        })}
      </dl>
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
