import { useState } from "react";
import { BeforeAfter } from "./components/BeforeAfter";
import { Changes } from "./components/Changes";
import { Comparison } from "./components/Comparison";
import { Margin } from "./components/Margin";
import { Group, TaskList } from "./components/Tasks";
import { Verdict } from "./components/Verdict";
import { tasks } from "./components/format";
import type { Model, Result } from "./result";

const REPO = "https://github.com/Zeroum2345/mcp-tester";

export function App({ result }: { result: Result }) {
  // The model shown is in the address (#m1), so a link can point at it.
  const [index, setIndex] = useState(() => {
    const asked = Number(location.hash.slice(2));
    return location.hash.startsWith("#m") && result.models[asked] ? asked : 0;
  });
  const model = result.models[index];
  const pick = (next: Model) => {
    const to = result.models.indexOf(next);
    history.replaceState(null, "", `#m${to}`);
    setIndex(to);
  };
  const date = new Date(result.last_call * 1000).toLocaleDateString("en", { dateStyle: "long" });
  return (
    <main>
      <Verdict model={model} result={result} id="verdict" onPick={pick}>
        <header>
          <p className="brand">toolverdict</p>
          {result.models.some((m) => m.simulated) && (
            <p className="notice" role="note">
              <strong>Simulated data.</strong> A fake model wrote these answers. They say nothing
              about real models.
            </p>
          )}
          <h1>Did the new tool descriptions help?</h1>
          {result.about && <p className="about">{result.about}</p>}
        </header>
      </Verdict>
      <Changes changes={result.changes} />
      <Evidence key={index} model={model} result={result} />
      <section className="wrap split">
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
          <li>No tool is ever executed. Only the model’s choice is recorded.</li>
          {result.models.length > 1 && (
            <li>Each extra model raises the chance that one of the verdicts is wrong by luck.</li>
          )}
        </ul>
      </section>
      <footer>
        <div className="wrap">
          <p className="brand">toolverdict</p>
          <nav aria-label="About this project">
            <a href={REPO}>Source code</a>
            <a href="./design.html">How this page is designed</a>
          </nav>
          <p className="quiet">
            Experiment {result.experiment}, last call on {date}.
          </p>
        </div>
      </footer>
    </main>
  );
}

function Evidence({ model, result }: { model: Model; result: Result }) {
  const worse = model.rows.filter((r) => r.diff < 0);
  if (!model.versions) return null;
  return (
    <article className="wrap" aria-labelledby="verdict">
      <BeforeAfter model={model} versions={model.versions} result={result} />
      <Margin model={model} repetitions={result.repetitions} />
      <section>
        <h3>{worse.length ? `${tasks(worse.length)} got worse` : "No task got worse"}</h3>
        <TaskList rows={worse} firstOpen />
        <Group title="Improved" rows={model.rows.filter((r) => r.diff > 0)} />
        <Group title="No change" rows={model.rows.filter((r) => r.diff === 0)} />
      </section>
      <Comparison a={model.versions.A} b={model.versions.B} />
    </article>
  );
}
