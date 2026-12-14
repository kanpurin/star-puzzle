import assert from 'node:assert/strict';
import { Pekopuzzle } from '../src/_lean/Pekopuzzle/Api.ts';
import { SIZE, findUpToTwoSolutions, generateUniqueCandidate } from '../src/generator.ts';
import { decodeBoardCode, encodeBoardCode } from '../src/shareCode.ts';
import { needsTopDeductionEarly } from '../src/difficulty.ts';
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

function conflicts(a, b, regions) {
  const ar = Math.floor(a / SIZE), br = Math.floor(b / SIZE);
  const ac = a % SIZE, bc = b % SIZE;
  return ar === br || ac === bc || regions[a] === regions[b]
    || (Math.abs(ar - br) <= 1 && Math.abs(ac - bc) <= 1);
}

function findPairElimination(regions, state) {
  const placed = new Set(regions.filter((_, cell) => state[cell] === 1));
  const open = regions.map((_, cell) => cell).filter(cell => state[cell] === 0);
  const groups = Array.from({ length: SIZE }, (_, r) => open.filter(cell => regions[cell] === r));
  for (let a = 0; a < SIZE; a++) {
    if (placed.has(a) || groups[a].length < 2) continue;
    for (let b = a + 1; b < SIZE; b++) {
      if (placed.has(b) || groups[b].length < 2 || groups[a].length * groups[b].length > 16) continue;
      const pairs = groups[a].flatMap(p => groups[b].filter(q => !conflicts(p, q, regions)).map(q => [p, q]));
      if (!pairs.length) continue;
      const cells = open.filter(cell => regions[cell] !== a && regions[cell] !== b
        && pairs.every(([p, q]) => conflicts(cell, p, regions) || conflicts(cell, q, regions)));
      if (cells.length) return { regions: [a + 1, b + 1], compatiblePairs: pairs.length, cells };
    }
  }
  return null;
}

function replayAction(state, action, exact) {
  const cell = Number(action.targetRow) * SIZE + Number(action.targetCol);
  const mark = Number(action.rule) === 0 ? 1 : 2;
  assert.equal(state[cell], 0, 'Each step must address an open cell');
  assert.equal(exact.includes(cell), mark === 1, 'Each step must preserve the enumerated answer');
  state[cell] = mark;
}

assert.equal(new Set(TOP_RESERVE_CODES).size, TOP_RESERVE_CODES.length);
for (const code of TOP_RESERVE_CODES) {
  const regions = decodeBoardCode(code);
  assert(regions, `Invalid reserve board ${code}`);
  const exact = exactSolutions(regions);
  assert.equal(exact.length, 1, `Reserve board ${code} must have one solution`);
  const four = Pekopuzzle.solveFlat(SIZE, 4, regions);
  assert(!four.solved, `Lv4 unexpectedly solved reserve board ${code}`);
  const five = Pekopuzzle.solveFlat(SIZE, 5, regions);
  assert(five.solved && needsTopDeductionEarly(five.trace), `Reserve board ${code} must need Lv5 early`);
  assert.deepEqual(five.solution.map(Number), exact[0].map(cell => cell % SIZE));
  const state = Array(regions.length).fill(0);
  for (const action of four.trace) replayAction(state, action, exact[0]);
  const hint = Pekopuzzle.findHintFlat(SIZE, 5, regions, state);
  assert.equal(Number(hint?.level), 5, `No Lv5 hint at the bottleneck of reserve board ${code}`);
}

function tryPairSolver(regions, trace, exact) {
  const state = Array(regions.length).fill(0);
  for (const action of trace) replayAction(state, action, exact);
  const first = findPairElimination(regions, state);
  let pair = first;
  let pairSteps = 0;
  while (pair) {
    pairSteps++;
    for (const cell of pair.cells) {
      assert(!exact.includes(cell), 'Pair elimination must preserve the enumerated answer');
      state[cell] = 2;
    }
    while (!exact.every(cell => state[cell] === 1)) {
      const hint = Pekopuzzle.findHintFlat(SIZE, 5, regions, state);
      if (!hint) break;
      replayAction(state, hint, exact);
    }
    if (exact.every(cell => state[cell] === 1)) return { first, pairSteps, solved: true };
    pair = findPairElimination(regions, state);
  }
  return { first, pairSteps, solved: false };
}

let sampled = 0;
let solvedAtFour = 0;
let rescuedAtFive = 0;
let pairAtFive = 0;
let rescuedByPair = 0;
const stalledExamples = [];
for (let attempt = 0; attempt < sampleSize * 5 && sampled < sampleSize; attempt++) {
  const grid = generateUniqueCandidate('hard');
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
  const experiment = tryPairSolver(regions, five.trace, exact[0]);
  if (experiment.first) {
    pairAtFive++;
    if (experiment.solved) rescuedByPair++;
    if (stalledExamples.length < 5) {
      stalledExamples.push({
        board: encodeBoardCode(regions), movesBeforeStall: five.trace.length,
        ...experiment.first, pairSteps: experiment.pairSteps, solved: experiment.solved,
      });
    }
  }
}
assert.equal(sampled, sampleSize, 'Could not generate enough unique candidates');
console.log(JSON.stringify({
  topReservesVerified: TOP_RESERVE_CODES.length,
  sampled, solvedAtFour, rescuedAtFive, stalledAtFive: sampled - solvedAtFour - rescuedAtFive,
  pairEliminationAtFive: pairAtFive, rescuedByPair, stalledExamples,
}, null, 2));
