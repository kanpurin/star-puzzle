import { Pekopuzzle, type Pekopuzzle_ApiAction } from './_lean/Pekopuzzle/Api.ts';
import { findPairDeduction, type PairDeduction } from './pairDeduction.ts';

export type ExtendedStep =
  | { kind: 'lean'; action: Pekopuzzle_ApiAction; targets: [number, number][] }
  | { kind: 'regionPair'; deduction: PairDeduction };

export function solveWithRegionPairs(regions: number[][]) {
  const n = regions.length;
  const flat = regions.flat();
  const initial = Pekopuzzle.solveFlat(n, 5, flat);
  const steps: ExtendedStep[] = initial.trace.map(action => ({
    kind: 'lean', action, targets: [[Number(action.targetRow), Number(action.targetCol)]],
  }));
  if (initial.solved) return { solution: initial.solution.map(Number), steps };

  const state: number[][] = regions.map(row => row.map(() => 0));
  const apply = (step: ExtendedStep) => {
    const targets = step.kind === 'lean' ? step.targets : step.deduction.targets;
    const mark = step.kind === 'lean' && Number(step.action.rule) === 0 ? 1 : 2;
    for (const [r, c] of targets) state[r][c] = mark;
  };
  for (const step of steps) apply(step);

  while (true) {
    const solution = state.map(row => row.indexOf(1));
    if (solution.every(col => col >= 0)) {
      return { solution: Pekopuzzle.isValidSolutionFlat(n, flat, solution) ? solution : null, steps };
    }

    const lean = Pekopuzzle.findHintBatchFlat(n, 5, flat, state.flat());
    let step: ExtendedStep;
    if (lean && lean.targets.length) {
      step = {
        kind: 'lean', action: lean.action,
        targets: lean.targets.map(({ row, col }) => [Number(row), Number(col)]),
      };
    } else {
      const deduction = findPairDeduction(regions, state);
      if (!deduction) return { solution: null, steps };
      step = { kind: 'regionPair', deduction };
    }
    apply(step);
    steps.push(step);
  }
}
