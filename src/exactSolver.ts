import { solveFlat } from './_lean/StarExact.ts';

export const UNKNOWN = 0;
export const PLACED = 1;
export const EXCLUDED = 2;

type Board = readonly (readonly number[])[];

export type ExactResult =
  | { kind: 'none' }
  | { kind: 'unique'; solution: number[] }
  | { kind: 'multiple'; solutions: [number[], number[]] };

/** Fast sampler for the puzzle generator's boundary repair. */
export function findSolutions(regions: Board, limit: number, marks?: Board): number[][] {
  const n = regions.length;
  const columns = Array<number>(n).fill(-1);
  const usedColumns = Array<boolean>(n).fill(false);
  const usedRegions = Array<boolean>(n).fill(false);
  const found: number[][] = [];
  const next = Array<number>(n).fill(0);
  const allColumns = Array.from({ length: n }, (_, c) => c);
  const candidates = regions.map((_, r) => {
    if (!marks) return allColumns;
    const fixed = allColumns.filter(c => marks[r][c] === PLACED);
    if (fixed.length) return fixed.length === 1 ? fixed : [];
    return allColumns.filter(c => marks[r][c] !== EXCLUDED);
  });

  // Each valid placement visits one branch, choosing its column in every row.
  // Nonconsecutive rows cannot touch, so only the preceding row needs checking.
  let r = 0;
  while (r >= 0 && found.length < limit) {
    if (r === n) {
      found.push(columns.slice());
      r--;
    } else {
      let chosen = false;
      while (next[r] < candidates[r].length) {
        const c = candidates[r][next[r]++];
        const region = regions[r][c];
        if (usedColumns[c] || usedRegions[region]) continue;
        if (r > 0 && Math.abs(columns[r - 1] - c) <= 1) continue;
        columns[r] = c;
        usedColumns[c] = usedRegions[region] = true;
        chosen = true;
        break;
      }
      if (chosen) {
        r++;
        if (r < n) next[r] = 0;
        continue;
      }
      r--;
    }
    if (r >= 0) {
      const c = columns[r];
      usedColumns[c] = usedRegions[regions[r][c]] = false;
    }
  }
  return found;
}

export function solveExact(regions: Board, marks?: Board): ExactResult {
  const n = regions.length;
  const flat = regions.flat();
  const ids = new Set(flat);
  if (!n || flat.length !== n * n || regions.some(row => row.length !== n) || ids.size !== n
    || [...ids].some(id => !Number.isInteger(id) || id < 0 || id >= n)) {
    throw new RangeError('Expected a square board with one region ID from 0 to size - 1 per cell');
  }
  if (marks && (marks.length !== n || marks.flat().length !== n * n || marks.some(row => row.length !== n
    || row.some(mark => mark !== UNKNOWN && mark !== PLACED && mark !== EXCLUDED)))) {
    throw new RangeError('Marks must have the same dimensions and contain only 0, 1 or 2');
  }

  const allowed = marks ? marks.flatMap(row => {
    const fixed = row.filter(mark => mark === PLACED).length;
    return row.map(mark => fixed === 0 ? mark !== EXCLUDED : fixed === 1 && mark === PLACED);
  }) : Array<boolean>(n * n).fill(true);
  const [first, second] = solveFlat(n, flat, allowed);
  if (!first) return { kind: 'none' };
  if (!second) return { kind: 'unique', solution: first.map(Number) };
  return { kind: 'multiple', solutions: [first.map(Number), second.map(Number)] };
}
