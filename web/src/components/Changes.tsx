import type { Result } from "../result";
import { NAMES } from "./format";
import { wordDiff } from "./wordDiff";

type Change = Result["changes"][number];

/** What the experiment changed, starting with the description that grew the most. */
export function Changes({ changes }: { changes: Change[] }) {
  if (!changes.length) return null;
  const [first, ...rest] = [...changes].sort((x, y) => growth(y) - growth(x));
  return (
    <section className="wrap">
      <div className="intro">
        <h2>What changed in the descriptions</h2>
        <p className="lead">
          The model never sees a tool’s code. It reads a text like this one and decides which tool
          to call. This is the text that grew the most. New words are highlighted, and removed
          words are crossed out.
        </p>
      </div>
      <dl className="changes">
        <ChangeItem change={first} />
      </dl>
      {rest.length > 0 && (
        <details className="group">
          <summary>
            {rest.length} more {rest.length === 1 ? "change" : "changes"}
          </summary>
          <dl className="changes">
            {rest.map((change) => (
              <ChangeItem key={change.where} change={change} />
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}

const growth = (change: Change) => change.b.length - change.a.length;

function ChangeItem({ change }: { change: Change }) {
  const { a, b } = wordDiff(change.a, change.b);
  return (
    <div>
      <dt>
        <code>{change.where}</code>
      </dt>
      <dd className="pair">
        <div>
          <h4>{NAMES.A}</h4>
          <p>
            {change.a
              ? a.map((part, i) => (part.changed ? <del key={i}>{part.text}</del> : part.text))
              : "(no description)"}
          </p>
        </div>
        <div>
          <h4>{NAMES.B}</h4>
          <p>
            {change.b
              ? b.map((part, i) => (part.changed ? <ins key={i}>{part.text}</ins> : part.text))
              : "(no description)"}
          </p>
        </div>
      </dd>
    </div>
  );
}
