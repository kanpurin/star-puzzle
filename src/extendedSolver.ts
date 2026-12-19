import { Pekopuzzle, type Pekopuzzle_ApiAction } from './_lean/Pekopuzzle/Api.ts';
import { findPairDeduction, type PairDeduction } from './pairDeduction.ts';
import { findBugPlusOne, type BugPlusOne } from './bugPlusOne.ts';
import { solveExact } from './exactSolver.ts';

export type ExtendedStep =
  | { kind: 'lean'; action: Pekopuzzle_ApiAction; targets: [number, number][] }
  | { kind: 'regionPair'; deduction: PairDeduction }
  | { kind: 'bugPlusOne'; deduction: BugPlusOne };

export function solveWithRegionPairs(regions: number[][], useBugPlusOne = true) {
  const n = regions.length;
  const flat = regions.flat();
  const initial = Pekopuzzle.solveFlat(n, 5, flat);
  const steps: ExtendedStep[] = [];
  const state: number[][] = regions.map(row => row.map(() => 0));
  const getBug = (): BugPlusOne | null => {
    if (!useBugPlusOne) return null;
    const bug = findBugPlusOne(regions, state);
    return bug && (bug.kind !== 'exchange' || solveExact(regions, state).kind === 'unique') ? bug : null;
  };
  const apply = (step: ExtendedStep) => {
    const targets = step.kind === 'lean' ? step.targets
      : step.kind === 'regionPair' ? step.deduction.targets : [step.deduction.target];
    const mark = step.kind === 'bugPlusOne' || (step.kind === 'lean' && Number(step.action.rule) === 0) ? 1 : 2;
    for (const [r, c] of targets) state[r][c] = mark;
  };
  let usedBug = false;
  for (const action of initial.trace) {
    const bug = Number(action.rule) !== 1 ? getBug() : null;
    if (bug) {
      const step: ExtendedStep = { kind: 'bugPlusOne', deduction: bug };
      apply(step);
      steps.push(step);
      usedBug = true;
      break;
    }
    const step: ExtendedStep = {
      kind: 'lean', action, targets: [[Number(action.targetRow), Number(action.targetCol)]],
    };
    apply(step);
    steps.push(step);
  }
  if (initial.solved && !usedBug) return { solution: initial.solution.map(Number), steps };

  while (true) {
    const solution = state.map(row => row.indexOf(1));
    if (solution.every(col => col >= 0)) {
      return { solution: Pekopuzzle.isValidSolutionFlat(n, flat, solution) ? solution : null, steps };
    }

    const bug = getBug();
    const lean = bug ? null : Pekopuzzle.findHintBatchFlat(n, 5, flat, state.flat());
    let step: ExtendedStep;
    if (bug) {
      step = { kind: 'bugPlusOne', deduction: bug };
    } else if (lean && lean.targets.length) {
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
