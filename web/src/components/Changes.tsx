import { Fragment } from "react";
import type { Result } from "../result";
import { NAMES } from "./format";

export function Changes({ result }: { result: Result }) {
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
