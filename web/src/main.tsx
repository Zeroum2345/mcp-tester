import "@fontsource-variable/atkinson-hyperlegible-next";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import type { Result } from "./result";
import "./style.css";

const root = createRoot(document.getElementById("root")!);

try {
  const response = await fetch("./result.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  root.render(<App result={(await response.json()) as Result} />);
} catch {
  root.render(
    <main className="wrap">
      <h1>No result to show</h1>
      <p>
        This page reads <code>result.json</code>, and it is missing or damaged. Create it with{" "}
        <code>toolverdict export</code> and reload.
      </p>
    </main>,
  );
}
