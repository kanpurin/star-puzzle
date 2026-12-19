import { checkBinaryBugFlat, checkBugFlat } from './_lean/StarBug.ts';
import { EXCLUDED, PLACED, UNKNOWN } from './exactSolver.ts';

type Cell = [number, number];

export interface BugPlusOne {
  target: Cell;
  kind: 'exchange' | 'cycle' | 'conflicts';
  alternatives: Cell[][];
}

/** Find a swappable exact-cover component when the extra candidate is removed. */
export function findBugPlusOne(regions: number[][], state: number[][]): BugPlusOne | null {
  const n = regions.length;
  const flat = regions.flat();
  const marks = state.flat();
  const allowed = state.flatMap(row => {
    const fixed = row.filter(mark => mark === PLACED).length;
    return row.map(mark => fixed === 0 ? mark !== EXCLUDED : fixed === 1 && mark === PLACED);
  });
  const groups: number[][] = Array.from({ length: 3 * n }, () => []);
  const groupsOf = (cell: number) => [Math.floor(cell / n), n + cell % n, 2 * n + flat[cell]];
  for (let cell = 0; cell < allowed.length; cell++) {
    if (allowed[cell]) for (const group of groupsOf(cell)) groups[group].push(cell);
  }
  const adjacency: number[][] = Array.from({ length: n * n }, (_, cell) => {
    const r = Math.floor(cell / n), c = cell % n;
    const neighbors: number[] = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if ((!dr && !dc) || r + dr < 0 || r + dr >= n || c + dc < 0 || c + dc >= n) continue;
      neighbors.push((r + dr) * n + c + dc);
    }
    return neighbors;
  });
  for (let target = 0; target < marks.length; target++) {
    if (marks[target] !== UNKNOWN || !allowed[target]) continue;
    const starters = groupsOf(target).filter(group => groups[group].length === 3);
    if (!starters.length) continue;
    const visited = new Set<number>();
    for (const starter of starters) {
      const first = groups[starter].find(cell => cell !== target)!;
      if (visited.has(first)) continue;
      const colors = new Map<number, number>([[first, 0]]);
      const paths = new Map<number, number[]>([[first, []]]);
      const queue = [first];
      let closed = true;
      let cycle: number[] | undefined;
      for (const cell of queue) {
        visited.add(cell);
        const opposite = 1 - colors.get(cell)!;
        for (const group of groupsOf(cell)) {
          const pair = groups[group].filter(candidate => candidate !== target);
          if (pair.length !== 2) { closed = false; continue; }
          const other = pair.find(candidate => candidate !== cell)!;
          if (!colors.has(other)) {
            colors.set(other, opposite);
            paths.set(other, [...paths.get(cell)!, other]);
            queue.push(other);
          } else if (colors.get(other) !== opposite) {
            cycle = [...paths.get(cell)!, other, ...[first, ...paths.get(other)!].slice(0, -1).reverse()];
            break;
          }
        }
        if (cycle) break;
      }
      const coord = (cell: number): Cell => [Math.floor(cell / n), cell % n];
      if (cycle && checkBinaryBugFlat(n, flat, allowed, target, first, cycle, [], cycle, [])) {
        return { target: coord(target), kind: 'cycle', alternatives: [[first, ...cycle].map(coord)] };
      }
      if (cycle) continue;
      const conflicts: [number, number][] = [];
      for (const cell of queue) {
        for (const other of adjacency[cell]) {
          if (other === target || !allowed[other]) continue;
          if (!colors.has(other)) {
            closed = false;
          } else if (colors.get(other) === colors.get(cell)) {
            closed = false;
            conflicts[colors.get(cell)!] ??= [cell, other];
          }
        }
      }
      if (conflicts[0] && conflicts[1]) {
        const [f1, f2] = conflicts[1].map(cell => paths.get(cell)!);
        const [t1, t2] = conflicts[0].map(cell => paths.get(cell)!);
        if (checkBinaryBugFlat(n, flat, allowed, target, first, f1, f2, t1, t2)) {
          return { target: coord(target), kind: 'conflicts', alternatives: [f1, f2, t1, t2].map(path => [first, ...path].map(coord)) };
        }
      }
      if (!closed) continue;
      const a = queue.filter(cell => colors.get(cell) === 0);
      const b = queue.filter(cell => colors.get(cell) === 1);
      if (!checkBugFlat(n, flat, allowed, target, a, b)) continue;
      return { target: coord(target), kind: 'exchange', alternatives: [a.map(coord), b.map(coord)] };
    }
  }
  return null;
}
