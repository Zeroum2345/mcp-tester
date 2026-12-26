import { type CSSProperties, useEffect, useRef, useState } from "react";
import type { Both, Model, Result, Row, Totals, Version } from "../result";
import { NAMES, VERSIONS, percent, side, times } from "./format";
import { Answers } from "./Tasks";
import { useSeen } from "./useSeen";

/** The same squares under A and under B: each one slides to how often its task was right. */
export function BeforeAfter(props: { model: Model; versions: Both<Totals>; result: Result }) {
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
