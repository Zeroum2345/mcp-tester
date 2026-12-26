import { type CSSProperties, useMemo, useRef, useState } from "react";
import type { Model } from "../result";
import { points, side } from "./format";
import { useSeen } from "./useSeen";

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
export function Margin({ model, repetitions }: { model: Model; repetitions: number }) {
  const { dots, bins, tallest, position } = useMemo(() => draw(model, repetitions), [model, repetitions]);
  const [plays, setPlays] = useState(0);
  const figure = useRef<HTMLElement>(null);
  const seen = useSeen(figure);
  const [low, high, diff] = [model.low!, model.high!, model.diff!];
  const reading = low > 0 ? "stays above zero" : high < 0 ? "stays below zero" : "includes zero";

  return (
    <section className="split">
      <div>
        <h3>The margin of error {reading}</h3>
      <p className="lead">
        Would other tasks give the same answer? Each block draws {model.rows.length} of these tasks
        at random, with repeats, and marks their average change. The bar holds the middle 95%. A
        verdict needs the whole bar on one side of the dashed line.
      </p>
      </div>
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
