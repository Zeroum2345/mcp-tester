import "@fontsource-variable/atkinson-hyperlegible-next";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { NoResult } from "./components/NoResult";
import type { Result } from "./result";
import "./tokens.css";
import "./style.css";

const root = createRoot(document.getElementById("root")!);

try {
  const response = await fetch("./result.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  root.render(<App result={(await response.json()) as Result} />);
} catch {
  root.render(
    <main className="wrap">
      <NoResult />
    </main>,
  );
}
