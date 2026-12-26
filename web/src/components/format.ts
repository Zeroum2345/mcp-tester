import type { Version } from "../result";

export const VERSIONS: Version[] = ["A", "B"];
export const NAMES = { A: "A, current", B: "B, new" };
export const HEADLINES = { improved: "Improved", worse: "Got worse", inconclusive: "Inconclusive" };

export const percent = (n: number) => `${Math.round(n * 100)}%`;
export const signed = (n: number, digits: number) => {
  const size = Math.abs(n).toFixed(digits);
  return `${Number(size) === 0 ? "" : n > 0 ? "+" : "−"}${size}`;
};
export const points = (n: number) => signed(n * 100, 1);
export const tasks = (n: number) => `${n} ${n === 1 ? "task" : "tasks"}`;
export const times = (n: number) => (n === 1 ? "once" : `${n} times`);
export const side = (n: number) => (n < 0 ? "worse" : n > 0 ? "better" : "same");
