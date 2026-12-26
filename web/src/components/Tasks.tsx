import type { Answer, Row } from "../result";
import { NAMES, VERSIONS, percent, tasks } from "./format";

const biggestFirst = (rows: Row[]) =>
  [...rows].sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));

export function Group({ title, rows }: { title: string; rows: Row[] }) {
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

export function TaskList({ rows, firstOpen }: { rows: Row[]; firstOpen?: boolean }) {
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

export function Answers({ row }: { row: Row }) {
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
