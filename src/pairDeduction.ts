type Cell = [row: number, column: number];

export interface PairDeduction {
  regions: [number, number];
  pairs: [Cell, Cell][];
  targets: [Cell, ...Cell[]];
}

const MAX_PAIR_CANDIDATES = 16;

export function findPairDeduction(regionGrid: number[][], marks: number[][]): PairDeduction | null {
  const n = regionGrid.length;
  const open: Cell[] = [];
  const placed: Cell[] = [];
  const candidates: Cell[][] = Array.from({ length: n }, () => []);
  const region = ([r, c]: Cell) => regionGrid[r][c];
  const conflicts = (a: Cell, b: Cell) => {
    const [r, c] = a, [s, d] = b;
    return r === s || c === d || region(a) === region(b)
      || (Math.abs(r - s) <= 1 && Math.abs(c - d) <= 1);
  };

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (marks[r][c] === 0) open.push([r, c]);
      if (marks[r][c] === 1) placed.push([r, c]);
    }
  }
  if (placed.some((a, i) => placed.slice(i + 1).some(b => conflicts(a, b)))) return null;
  const unblocked = open.filter(cell => !placed.some(star => conflicts(cell, star)));
  for (const cell of unblocked) candidates[region(cell)].push(cell);

  let best: PairDeduction | null = null;
  for (let a = 0; a < n; a++) {
    if (candidates[a].length < 2) continue;
    for (let b = a + 1; b < n; b++) {
      if (candidates[b].length < 2 || candidates[a].length * candidates[b].length > MAX_PAIR_CANDIDATES) continue;
      const pairs: PairDeduction['pairs'] = [];
      for (const p of candidates[a]) {
        for (const q of candidates[b]) {
          if (!conflicts(p, q)) pairs.push([p, q]);
        }
      }
      if (pairs.length === 0) continue;

      // A valid solution extending these marks uses one of the enumerated pairs.
      // Exclude a cell only if no pair can coexist with a star there. A cell in
      // one of the source regions can coexist with the pair that contains it.
      const [first, ...rest] = unblocked.filter(cell => pairs.every(([p, q]) =>
        cell !== p && cell !== q && (conflicts(cell, p) || conflicts(cell, q))));
      if (!first) continue;
      const targets: PairDeduction['targets'] = [first, ...rest];
      if (!best || targets.length > best.targets.length
        || (targets.length === best.targets.length && pairs.length < best.pairs.length)) {
        best = { regions: [a, b], pairs, targets };
      }
    }
  }
  return best;
}
