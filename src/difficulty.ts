import type { Pekopuzzle_ApiAction } from './_lean/Pekopuzzle/Api.ts';

export function deductionReason(action: Pekopuzzle_ApiAction): string {
  const groupKey = (groups: Pekopuzzle_ApiAction['groups1']) =>
    groups.map(({ kind, idx, idx2 }) => `${kind}:${idx}:${idx2}`).sort().join(',');
  switch (Number(action.rule)) {
    case 0:
      return `place:${action.targetRow}:${action.targetCol}`;
    case 1:
      return `star:${action.fromRow}:${action.fromCol}`;
    default:
      return `${action.rule}/${groupKey(action.groups1)}/${groupKey(action.groups2)}`;
  }
}

export function profileTrace(trace: readonly Pekopuzzle_ApiAction[]) {
  const opening = new Set<string>();
  const advanced = new Set<string>();
  const middle = new Set<string>();
  let stars = 0;
  for (const action of trace) {
    if (Number(action.rule) === 0) {
      stars++;
      continue;
    }
    const reason = deductionReason(action);
    if (stars === 0) opening.add(reason);
    if (Number(action.level) < 4) continue;
    advanced.add(reason);
    if (stars >= 1 && stars <= 6) middle.add(reason);
  }
  return { opening: opening.size, advanced: advanced.size, middle: middle.size };
}

export function hardPuzzleScore(profile: ReturnType<typeof profileTrace>): number {
  // Prefer an accessible start, then two distinct advanced deductions, one mid-board.
  const openingPenalty = Math.max(0, profile.opening - 6);
  return 12 - 2 * Math.min(openingPenalty, 6)
    + 2 * Math.min(profile.advanced, 2) + 4 * Math.min(profile.middle, 1);
}

export const IDEAL_HARD_SCORE = 20;

export function topBreakthroughs(trace: readonly Pekopuzzle_ApiAction[]) {
  const firstByReason = new Map<string, { placed: number; settled: number; resumed: boolean }>();
  const settled = new Set<string>();
  let placed = 0;
  let previousTop: number | undefined;
  for (const action of trace) {
    if (Number(action.level) === 5) {
      const reason = deductionReason(action);
      if (!firstByReason.has(reason)) {
        firstByReason.set(reason, { placed, settled: settled.size,
          resumed: previousTop !== undefined && settled.size > previousTop + 1 });
      }
      previousTop = settled.size;
    }
    const target = `${action.targetRow},${action.targetCol}`;
    if (Number(action.rule) === 0 && !settled.has(target)) placed++;
    settled.add(target);
  }
  return [...firstByReason.values()];
}

export function meetsTopDifficulty(trace: readonly Pekopuzzle_ApiAction[]): boolean {
  const [opening, ...later] = topBreakthroughs(trace);
  // At least half the 9×9 grid is known and a star was placed between the breakthroughs.
  return opening !== undefined && opening.placed <= 2
    && later.some(next => next.resumed && next.settled >= 41 && next.placed > opening.placed);
}
