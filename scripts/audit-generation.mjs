import assert from 'node:assert/strict';
import { Pekopuzzle } from '../src/_lean/Pekopuzzle/Api.ts';
import { ENHANCED_HINT_LEVEL, SIZE, findUpToTwoSolutions, generateCandidate, loadBugPuzzle, loadSharedPuzzle } from '../src/generator.ts';
import {
  decodeBoardCode, encodeBoardCode, distanceFromRecentBorders, puzzleBorders,
  puzzleLayoutKey, solutionFamilyKey,
} from '../src/shareCode.ts';
import { meetsTopDifficulty, topBreakthroughs } from '../src/difficulty.ts';
import { solveWithRegionPairs } from '../src/extendedSolver.ts';
import { findPairDeduction } from '../src/pairDeduction.ts';
import { dispatchLogicRequest } from '../src/logicDispatch.ts';
import { LogicWorkerClient } from '../src/logicClient.ts';
import { describeHint } from '../src/hints.ts';
import { TOP_RESERVE_CODES } from '../src/topReserves.ts';

const sampleSize = Number(process.argv[2] ?? 100);
let seed = Number(process.argv[3] ?? 52291);
assert(Number.isSafeInteger(sampleSize) && sampleSize > 0, 'Use a positive sample size');
assert(Number.isSafeInteger(seed), 'Use an integer seed');
Math.random = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

// Enumerate every row/column placement with non-touching stars independently
// of the generator's search. Region constraints are checked only afterwards.
const placements = [];
function enumerate(cells, usedColumns, previousColumn) {
  if (cells.length === SIZE) {
    placements.push(cells);
    return;
  }
  for (let column = 0; column < SIZE; column++) {
    const bit = 1 << column;
    if ((usedColumns & bit) || Math.abs(previousColumn - column) <= 1) continue;
    enumerate([...cells, cells.length * SIZE + column], usedColumns | bit, column);
  }
}
enumerate([], 0, -2);
assert.equal(placements.length, 47_622);

function exactSolutions(regions) {
  const found = [];
  for (const placement of placements) {
    let used = 0;
    for (const cell of placement) {
      const bit = 1 << regions[cell];
      if (used & bit) break;
      used |= bit;
    }
    if (used === (1 << SIZE) - 1) found.push(placement);
    if (found.length === 2) break;
  }
  return found;
}
assert.equal(exactSolutions(Array(SIZE * SIZE).fill(0)).length, 0);
assert.equal(exactSolutions(Array.from({ length: SIZE * SIZE }, (_, i) => i % SIZE)).length, 2);

function replayMark(state, [r, c], mark, exact) {
  const cell = r * SIZE + c;
  assert.equal(state[cell], 0, 'Each step must address an open cell');
  assert.equal(exact.includes(cell), mark === 1, 'Each step must preserve the enumerated answer');
  state[cell] = mark;
}

const groupRows = flat => Array.from({ length: SIZE }, (_, r) => flat.slice(r * SIZE, (r + 1) * SIZE));

// Give two regions only the candidates from two known solutions, then check
// deductions against every completion compatible with those visible marks.
const columnRegions = Array.from({ length: SIZE * SIZE }, (_, i) => i % SIZE);
let multiAnswerChecks = 0;
for (let col = 0; col < SIZE - 1; col++) {
  const pair = [placements[0], placements[placements.length - 1 - col]];
  const marks = columnRegions.map((region, cell) =>
    (region === col || region === col + 1) && !pair.some(solution => solution.includes(cell)) ? 2 : 0);
  const compatible = placements.filter(solution => solution.every(cell => marks[cell] === 0));
  assert(compatible.length >= 2);
  const deduction = findPairDeduction(groupRows(columnRegions), groupRows(marks));
  if (!deduction) continue;
  multiAnswerChecks++;
  for (const [r, c] of deduction.targets) {
    assert(compatible.every(solution => !solution.includes(r * SIZE + c)));
  }
}
assert(multiAnswerChecks > 0);

assert.equal(new Set(TOP_RESERVE_CODES).size, TOP_RESERVE_CODES.length);
const reserveFamilies = new Set();
const oldReserve = loadSharedPuzzle('AKUHQRMAuQFDfSzIB-NUyTiPFZomNtG2gabfM8CZm20f');
assert(oldReserve?.maxLevelUsed === 5 && topBreakthroughs(oldReserve.trace).length === 1);
assert(!meetsTopDifficulty(oldReserve.trace), 'A single Lv5 deduction must not qualify');
for (const code of TOP_RESERVE_CODES) {
  const regions = decodeBoardCode(code);
  assert(regions, `Invalid reserve board ${code}`);
  const exact = exactSolutions(regions);
  assert.equal(exact.length, 1, `Reserve board ${code} must have one solution`);
  const four = Pekopuzzle.solveFlat(SIZE, 4, regions);
  assert(!four.solved, `Lv4 unexpectedly solved reserve board ${code}`);
  const puzzle = loadSharedPuzzle(code);
  assert(puzzle?.maxLevelUsed === 5 && meetsTopDifficulty(puzzle.trace),
    `Reserve board ${code} must need distinct early and late Lv5 deductions`);
  const [early, ...later] = topBreakthroughs(puzzle.trace);
  assert(early && later.some(step => step.resumed && step.settled >= 41));
  assert.deepEqual(puzzle.solutionCols, exact[0].map(cell => cell % SIZE));
  const family = solutionFamilyKey(puzzle.solutionCols);
  assert.equal(solutionFamilyKey(puzzle.solutionCols.slice().reverse()), family);
  assert.equal(solutionFamilyKey(puzzle.solutionCols.map(c => SIZE - 1 - c)), family);
  const layout = puzzleLayoutKey(regions);
  const reflected = groupRows(regions).map(row => row.slice().reverse()).flat();
  assert.equal(distanceFromRecentBorders(puzzleLayoutKey(reflected), [puzzleBorders(layout)]), 0);
  reserveFamilies.add(family);
  const state = Array(regions.length).fill(0);
  for (const action of four.trace) {
    replayMark(state, [Number(action.targetRow), Number(action.targetCol)], Number(action.rule) === 0 ? 1 : 2, exact[0]);
  }
  const hint = Pekopuzzle.findHintFlat(SIZE, 5, regions, state);
  assert.equal(Number(hint?.level), 5, `No Lv5 hint at the bottleneck of reserve board ${code}`);
}
assert(reserveFamilies.size >= 15, 'The top reserves must contain at least fifteen distinct star placements');

for (const [code, kind] of [
  ['AbKyuZEcocTLLIgS0ZdH3qo40nPV6l8de6C3UTlHeSwv', 'conflicts'],
  ['AVIcjllEmozPFl1SvnuRh8kRwB4hmDNtto-WuRxoZ084', 'cycle'],
]) {
  const puzzle = loadBugPuzzle(code);
  assert(puzzle?.extendedSteps, 'Generated BUG+1 example must have a verified complete trace');
  const exact = exactSolutions(puzzle.flatRegions);
  assert.equal(exact.length, 1);
  const state = Array(SIZE * SIZE).fill(0);
  let found = false;
  for (const step of puzzle.extendedSteps) {
    if (step.kind === 'bugPlusOne') {
      const hint = dispatchLogicRequest({
        id: 0, kind: 'hint', regionGrid: puzzle.regionGrid, flatRegions: puzzle.flatRegions,
        playerStateGrid: groupRows(state), solutionCols: puzzle.solutionCols, maxLevel: ENHANCED_HINT_LEVEL,
      }).hint;
      assert.equal(hint?.kind, 'bugPlusOne');
      assert.equal(hint.deduction.kind, kind);
      assert.deepEqual(hint.targets, [step.deduction.target]);
      assert(describeHint(hint, puzzle.regionGrid, 'ja').evidence?.length);
      replayMark(state, step.deduction.target, 1, exact[0]);
      found = true;
    } else {
      const targets = step.kind === 'lean' ? step.targets : step.deduction.targets;
      const mark = step.kind === 'lean' && Number(step.action.rule) === 0 ? 1 : 2;
      for (const target of targets) replayMark(state, target, mark, exact[0]);
    }
  }
  assert(found);
  assert.deepEqual(groupRows(state).map(row => row.indexOf(1)), puzzle.solutionCols);
}

function auditPairSolver(grid, exact) {
  const solutionCols = exact.map(cell => cell % SIZE);
  const { solution, steps } = solveWithRegionPairs(grid, false);
  if (solution) assert.deepEqual(solution, solutionCols);
  const state = Array(SIZE * SIZE).fill(0);
  let first = null;
  let pairSteps = 0;
  for (const step of steps) {
    if (step.kind === 'regionPair') {
      pairSteps++;
      if (!first) {
        first = step.deduction;
        const request = { id: 1, kind: 'hint', regionGrid: grid, flatRegions: grid.flat(),
          playerStateGrid: groupRows(state), solutionCols, maxLevel: ENHANCED_HINT_LEVEL };
        const { hint } = dispatchLogicRequest(request);
        if (hint?.kind === 'bugPlusOne') {
          assert(exact.includes(hint.targets[0][0] * SIZE + hint.targets[0][1]));
        } else {
          assert.equal(hint?.kind, 'regionPair');
          assert.deepEqual(hint.targets, first.targets);
          assert.equal(describeHint(hint, grid, 'ja').evidence.length, first.pairs.length);
        }

        const [r, c] = first.targets[0];
        request.playerStateGrid[r][c] = 1;
        const wrong = dispatchLogicRequest(request).hint;
        assert.equal(wrong?.kind, 'mistakeStar', 'Correct an incompatible player mark before deduction');
      }
      for (const target of step.deduction.targets) replayMark(state, target, 2, exact);
    } else {
      const mark = Number(step.action.rule) === 0 ? 1 : 2;
      for (const target of step.targets) replayMark(state, target, mark, exact);
    }
  }
  if (!solution) {
    const { hint } = dispatchLogicRequest({ id: 2, kind: 'hint', regionGrid: grid, flatRegions: grid.flat(),
      playerStateGrid: groupRows(state), solutionCols, maxLevel: ENHANCED_HINT_LEVEL });
    assert(hint?.kind === 'exactPlacement' || hint?.kind === 'bugPlusOne', 'The game should offer a sound placement after earlier deductions stall');
    const [r, c] = hint.targets[0];
    assert.equal(c, solutionCols[r]);
    assert.equal(state[r * SIZE + c], 0);
  }
  return { first, pairSteps, solved: solution !== null };
}

const reserve = loadSharedPuzzle(TOP_RESERVE_CODES[0]);
const almostDone = reserve.regionGrid.map((row, r) =>
  row.map((_, c) => c === reserve.solutionCols[r] ? Number(r < SIZE - 1) : 2));
const auto = Pekopuzzle.findBasicAutoPlaceFlat(SIZE, reserve.flatRegions, almostDone.flat());
assert.deepEqual([Number(auto?.targetRow), Number(auto?.targetCol)], [SIZE - 1, reserve.solutionCols.at(-1)]);
assert.equal(Pekopuzzle.findBasicAutoPlaceFlat(SIZE, reserve.flatRegions,
  almostDone.flat().map(mark => mark === 0 ? 1 : mark)), null);

const client = new LogicWorkerClient();
const requestHint = level => client.findHint(reserve.regionGrid, reserve.flatRegions,
  almostDone, reserve.solutionCols, level);
const hint = requestHint(1);
assert.equal(requestHint(1), hint, 'Reuse the same board and hint level');
assert.notEqual(requestHint(2), hint, 'Keep different hint levels separate');
assert.equal(requestHint(1), hint);
almostDone[SIZE - 1][reserve.solutionCols.at(-1)] = 2;
const staleBoardHint = requestHint(1);
assert.notEqual(staleBoardHint, hint, 'Refresh the hint when the board changes');
assert.equal((await staleBoardHint)?.kind, 'mistakeX');

let sampled = 0;
let solvedAtFour = 0;
let rescuedAtFive = 0;
let pairAtFive = 0;
let rescuedByPair = 0;
const stalledExamples = [];
for (let attempt = 0; attempt < sampleSize * 5 && sampled < sampleSize; attempt++) {
  const grid = generateCandidate('hard');
  if (!grid) continue;
  sampled++;
  const regions = grid.flat();
  const exact = exactSolutions(regions);
  assert.equal(exact.length, 1, 'A generated candidate must have exactly one solution');
  assert.deepEqual(findUpToTwoSolutions(grid), [exact[0].map(cell => cell % SIZE)]);

  const four = Pekopuzzle.solveFlat(SIZE, 4, regions);
  if (four.solved) {
    assert.deepEqual(four.solution.map(Number), exact[0].map(cell => cell % SIZE));
    solvedAtFour++;
    continue;
  }
  const five = Pekopuzzle.solveFlat(SIZE, 5, regions);
  if (five.solved) {
    assert.deepEqual(five.solution.map(Number), exact[0].map(cell => cell % SIZE));
    rescuedAtFive++;
    continue;
  }
  const experiment = auditPairSolver(grid, exact[0]);
  if (experiment.first) {
    pairAtFive++;
    if (experiment.solved) rescuedByPair++;
    if (stalledExamples.length < 5) {
      stalledExamples.push({
        board: encodeBoardCode(regions), movesBeforeStall: five.trace.length,
        regions: experiment.first.regions.map(id => id + 1),
        compatiblePairs: experiment.first.pairs.length,
        cells: experiment.first.targets,
        pairSteps: experiment.pairSteps, solved: experiment.solved,
      });
    }
  }
}
assert.equal(sampled, sampleSize, 'Could not generate enough unique candidates');
console.log(JSON.stringify({
  topReservesVerified: TOP_RESERVE_CODES.length, multiAnswerChecks,
  sampled, solvedAtFour, rescuedAtFive, stalledAtFive: sampled - solvedAtFour - rescuedAtFive,
  pairEliminationAtFive: pairAtFive, rescuedByPair, stalledExamples,
}, null, 2));
