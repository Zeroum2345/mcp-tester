import type { ReactNode } from "react";
import { BeforeAfter } from "./components/BeforeAfter";
import { Changes } from "./components/Changes";
import { Comparison } from "./components/Comparison";
import { Margin } from "./components/Margin";
import { Group, TaskList } from "./components/Tasks";
import { Verdict } from "./components/Verdict";
import { tasks } from "./components/format";
import type { Model, Result } from "./result";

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
          Experiment {result.experiment}, last call on {date}.{" "}
          <a href="./design.html">How this page is designed</a>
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
      <Verdict model={model} result={result} id={id} others={others}>
        {children}
      </Verdict>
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
