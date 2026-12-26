export interface Part {
  text: string;
  changed: boolean;
}

/** Splits both texts into runs of words they share, in order, and words only one of them has. */
export function wordDiff(before: string, after: string): { a: Part[]; b: Part[] } {
  const a = before.match(/\S+\s*/g) ?? [];
  const b = after.match(/\S+\s*/g) ?? [];
  const same = (i: number, j: number) => a[i].trim() === b[j].trim();
  // length[i][j]: the longest shared sequence between a from i on and b from j on.
  const length = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      length[i][j] = same(i, j)
        ? length[i + 1][j + 1] + 1
        : Math.max(length[i + 1][j], length[i][j + 1]);

  const parts = { a: [] as Part[], b: [] as Part[] };
  const add = (list: Part[], text: string, changed: boolean) => {
    const last = list.at(-1);
    if (last?.changed === changed) last.text += text;
    else list.push({ text, changed });
  };
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      add(parts.a, a[i++], false);
      add(parts.b, b[j++], false);
    } else if (j === b.length || (i < a.length && length[i + 1][j] >= length[i][j + 1])) {
      add(parts.a, a[i++], true);
    } else {
      add(parts.b, b[j++], true);
    }
  }
  return parts;
}
