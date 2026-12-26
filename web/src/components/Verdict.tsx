import { Fragment, type ReactNode } from "react";
import type { Model, Result } from "../result";
import { tokenChange } from "./Comparison";
import { HEADLINES, points } from "./format";

/** The answer, in one word across the screen. Its color is the outcome. */
export function Verdict(props: {
  model: Model;
  result: Result;
  id: string;
  others: Model[];
  children?: ReactNode;
}) {
  const { model, result, id, others, children } = props;
  return (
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
