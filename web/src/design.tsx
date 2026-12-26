import "@fontsource-variable/atkinson-hyperlegible-next";
import { type CSSProperties, Fragment, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BeforeAfter } from "./components/BeforeAfter";
import { Comparison } from "./components/Comparison";
import { Margin } from "./components/Margin";
import { NoResult } from "./components/NoResult";
import { TaskList } from "./components/Tasks";
import { Verdict } from "./components/Verdict";
import { SAMPLES } from "./samples";
import "./tokens.css";
import "./style.css";
import "./design.css";

type State = keyof typeof SAMPLES;
const LOG = "https://github.com/Zeroum2345/mcp-tester/blob/main/docs/decisions.md";

// [text or mark, surface, what it is for, lowest contrast allowed: 4.5 for text, 3 for marks]
const PAIRS: [string, string, string, number][] = [
  ["ink", "page", "Text", 4.5],
  ["quiet", "page", "Notes and captions", 4.5],
  ["quiet", "panel", "Notes on a panel", 4.5],
  ["better", "page", "Improved, right", 4.5],
  ["better", "panel", "Improved, on a panel", 4.5],
  ["worse", "page", "Got worse, wrong", 4.5],
  ["worse", "panel", "Got worse, on a panel", 4.5],
  ["same", "page", "Did not change, only as a mark", 3],
  ["same", "panel", "Did not change, on a panel", 3],
  ["ink", "line", "Words that changed", 4.5],
  ["page", "ink", "The version being shown", 4.5],
  ["on-band", "band-improved", "Verdict: improved", 4.5],
  ["on-band", "band-worse", "Verdict: got worse", 4.5],
  ["on-band", "band-inconclusive", "Verdict: inconclusive", 4.5],
];

const TYPE: [string, string, string, CSSProperties?][] = [
  ["number", "The rate of each version", "94%", { fontWeight: 700, letterSpacing: "-0.04em" }],
  ["heading", "Says the finding, not the topic", "2 tasks got worse", { fontWeight: 700, letterSpacing: "-0.03em" }],
  ["question", "The question the page answers", "Did the new tool descriptions help?", { fontWeight: 700 }],
  ["title", "The row that decides", "Right tool", { fontWeight: 700 }],
  ["lead", "One paragraph under a heading", "Each square is one task."],
  ["body", "Everything else", "Provider failures are retried."],
  ["small", "Code and small tables", "read_text_file", { fontFamily: "ui-monospace, monospace" }],
];

const SPACE: [string, string][] = [
  ["1", "Inside a label"],
  ["2", "Between related items"],
  ["3", "Rows"],
  ["4", "Paragraphs and panels"],
  ["5", "Side by side answers"],
  ["6", "Before a chart"],
  ["7", "Columns"],
];

function luminance(color: string) {
  const [r, g, b] = color.match(/[\d.]+/g)!.map((n) => {
    const c = Number(n) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** A pair of colors and its contrast, measured from what the browser really painted. */
function Strip({ pair: [front, back, use, least] }: { pair: (typeof PAIRS)[number] }) {
  const strip = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLElement>(null);
  const [ratio, setRatio] = useState(0);
  useLayoutEffect(() => {
    const [light, dark] = [
      luminance(getComputedStyle(mark.current!).backgroundColor),
      luminance(getComputedStyle(strip.current!).backgroundColor),
    ].sort((x, y) => y - x);
    setRatio((light + 0.05) / (dark + 0.05));
  }, []);
  const text = least === 3 ? "ink" : front;
  return (
    <div
      ref={strip}
      className="strip"
      style={{ color: `var(--${text})`, background: `var(--${back})` }}
    >
      <span>
        {use}
        <small>
          {front} on {back}
        </small>
      </span>
      <span>
        <i ref={mark} style={{ background: `var(--${front})` }} />{" "}
        <b data-ratio={ratio} data-least={least}>
          {(Math.floor(ratio * 10) / 10).toFixed(1)}
        </b>
      </span>
    </div>
  );
}

function States({ state, onPick }: { state: State; onPick: (state: State) => void }) {
  return (
    <div className="states" role="group" aria-label="Result shown">
      {(Object.keys(SAMPLES) as State[]).map((name) => (
        <button key={name} type="button" aria-pressed={state === name} onClick={() => onPick(name)}>
          {name}
        </button>
      ))}
    </div>
  );
}

function Design() {
  const [state, setState] = useState<State>("Improved");
  const result = SAMPLES[state];
  const model = result.models[0];
  const worse = model.rows.filter((r) => r.diff < 0);
  return (
    <main>
      <Verdict model={model} result={result} id="verdict">
        <header>
          <p className="brand">toolverdict</p>
          <a href="./">See the real result</a>
          <h1>A design that can say “we don’t know”</h1>
          <p className="about">
            This is the design system behind the page, with live pieces and sample data. Pick a
            result and the whole screen answers.
          </p>
          <States state={state} onPick={setState} />
        </header>
      </Verdict>

      <section className="wrap">
        <h2>Four rules decide the rest</h2>
        <dl className="principles">
          <div>
            <dt>The answer comes first</dt>
            <dd>
              One word fills the screen before any chart. “Inconclusive” gets the same size as
              “Improved”, because it is a result too.
            </dd>
          </div>
          <div>
            <dt>Color is an outcome</dt>
            <dd>
              Blue is better, orange is worse, gray did not change. The three always come with
              words, and never decorate.
            </dd>
          </div>
          <div>
            <dt>Things move only to show a change</dt>
            <dd>
              Squares slide from A to B, and blocks pile up into the margin of error. With reduced
              motion, the page goes straight to the result.
            </dd>
          </div>
          <div>
            <dt>Every claim opens</dt>
            <dd>
              Each number leads to the tasks behind it, and each task to what the model answered
              with both versions.
            </dd>
          </div>
        </dl>
      </section>

      <section className="wrap">
        <h2>Color, in both themes</h2>
        <p className="lead">
          The number is the contrast, measured by your browser on this page. Text needs at least
          4.5. The gray is only used as a mark, which needs 3.
        </p>
        <div className="themes">
          {["light", "dark"].map((theme) => (
            <div key={theme} style={{ colorScheme: theme }}>
              {PAIRS.map((pair) => (
                <Strip key={pair.join()} pair={pair} />
              ))}
            </div>
          ))}
        </div>
      </section>

      <section className="wrap">
        <h2>One typeface, seven sizes</h2>
        <p className="lead">
          Atkinson Hyperlegible Next was drawn for readers with low vision. Its zero has a slash
          and its letters are hard to confuse, which suits a page full of numbers.
        </p>
        <dl className="scale-list">
          {TYPE.map(([name, use, text, style]) => (
            <div key={name}>
              <dt>
                {name}
                <small>{use}</small>
              </dt>
              <dd style={{ ...style, fontSize: `var(--text-${name})` }}>{text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="wrap">
        <h2>Seven steps of space</h2>
        <dl className="scale-list">
          {SPACE.map(([step, use]) => (
            <div key={step}>
              <dt>
                space-{step}
                <small>{use}</small>
              </dt>
              <dd>
                <i style={{ width: `var(--space-${step})` }} />
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="wrap">
        <h2>The pieces, in every state</h2>
        <p className="lead">These are the same components the real page uses.</p>
        <States state={state} onPick={setState} />
        {model.versions ? (
          <Fragment key={state}>
            <BeforeAfter model={model} versions={model.versions} result={result} />
            <Margin model={model} repetitions={result.repetitions} />
            <section>
              <h3>What the model answered</h3>
              <TaskList rows={(worse.length ? worse : model.rows).slice(0, 3)} firstOpen />
            </section>
            <Comparison a={model.versions.A} b={model.versions.B} />
          </Fragment>
        ) : (
          <p className="lead">
            With no complete task, the page shows only the verdict above. An empty chart would look
            like a result.
          </p>
        )}
      </section>

      <section className="wrap">
        <h2>When there is no file</h2>
        <div className="empty">
          <NoResult />
        </div>
      </section>

      <section className="wrap">
        <h2>Built with AI, checked by tests</h2>
        <p className="lead">
          Marcus set the goals and made the choices. Claude Code wrote the code, measured the
          options and checked the result in a browser. Automated tests open this page and the real
          one on a computer and a phone width, in both themes. The <a href={LOG}>decision log</a>{" "}
          tells what was chosen, what was rejected and where the AI was wrong.
        </p>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Design />);
