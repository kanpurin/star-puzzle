type Cell = [row: number, column: number];

export function findLineExclusions(regions: number[][], marks: number[][]): Cell[] {
  const size = regions.length;
  const cells: Cell[] = regions.flatMap((row, r) => row.map((_, c): Cell => [r, c]));
  const unknown = cells.filter(([r, c]) => marks[r][c] === 0);
  const targets = new Set<Cell>();
  const region = ([r, c]: Cell) => regions[r][c];
  const row = ([r]: Cell) => r;
  const col = ([, c]: Cell) => c;
  for (const [from, to] of [[region, row], [region, col], [row, region], [col, region]]) {
    for (let id = 0; id < size; id++) {
      const group = cells.filter(cell => from(cell) === id);
      if (group.some(([r, c]) => marks[r][c] === 1)) continue;
      const candidates = group.filter(([r, c]) => marks[r][c] === 0);
      if (candidates.length < 2) continue;
      const destination = to(candidates[0]);
      if (!candidates.every(cell => to(cell) === destination)) continue;
      for (const cell of unknown) {
        if (from(cell) !== id && to(cell) === destination) targets.add(cell);
      }
    }
  }
  return [...targets];
}
