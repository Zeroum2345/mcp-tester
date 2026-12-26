// Written by verdict.export() in src/toolverdict/verdict.py.
export type Version = "A" | "B";
export type Both<T> = Record<Version, T>;

export interface Answer {
  right: boolean;
  invalid: boolean;
  calls: { tool: string; args: Record<string, unknown> | null }[];
  text: string;
}

export interface Row {
  id: string;
  prompt: string;
  expected: string;
  rate: Both<number>;
  diff: number;
  answers: Both<Answer[]>;
}

export interface Totals {
  tool: number;
  args: number | null;
  extra: number;
  invalid: number;
  tokens: number;
  cost: number | null;
  seconds: number;
}

export interface Model {
  id: string;
  simulated: boolean;
  verdict: "improved" | "worse" | "inconclusive";
  reason: string | null;
  diff: number | null;
  low: number | null;
  high: number | null;
  errors: number;
  versions: Both<Totals> | null;
  rows: Row[];
}

export interface Result {
  experiment: string;
  about: string;
  last_call: number;
  repetitions: number;
  test_tasks: number;
  tuning_tasks: number;
  min_tasks: number;
  changes: { where: string; a: string; b: string }[];
  models: Model[];
}
