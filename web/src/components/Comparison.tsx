import type { Both, Totals } from "../result";
import { NAMES, VERSIONS, percent, points, signed } from "./format";

export function tokenChange({ A, B }: Both<Totals>) {
  const extra = Math.round((B.tokens / A.tokens - 1) * 100);
  return !Number.isFinite(extra) || extra === 0
    ? "Both versions used about the same tokens"
    : `Version B used ${Math.abs(extra)}% ${extra > 0 ? "more" : "fewer"} tokens`;
}

export function Comparison({ a, b }: { a: Totals; b: Totals }) {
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
    <section className="split">
      <div>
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
      </div>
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
