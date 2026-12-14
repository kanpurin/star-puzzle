import assert from 'node:assert/strict';
import { solveExact } from '../src/exactSolver.ts';
import { parseBoard } from '../src/parseBoard.ts';
import { decodeBoardCode } from '../src/shareCode.ts';

// Independent oracle: enumerate complete column permutations before looking at
// region IDs or player marks. The shipping solver prunes them while branching.
function nonTouchingPermutations(n) {
  const found = [];
  function permute(prefix, rest) {
    if (rest.length === 0) {
      if (prefix.every((c, r) => r === 0 || Math.abs(c - prefix[r - 1]) > 1)) found.push(prefix);
      return;
    }
    for (const c of rest) permute([...prefix, c], rest.filter(other => other !== c));
  }
  permute([], Array.from({ length: n }, (_, i) => i));
  return found;
}

function oracle(regions, permutations, marks) {
  return permutations.filter(solution =>
    new Set(solution.map((c, r) => regions[r][c])).size === regions.length
    && (!marks || marks.every((row, r) => row.every((mark, c) =>
      mark === 0 || (mark === 1) === (solution[r] === c)))));
}

const counts = { none: 0, unique: 0, multiple: 0 };
function compare(regions, permutations, marks) {
  const expected = oracle(regions, permutations, marks);
  const actual = solveExact(regions, marks);
  if (expected.length === 0) assert.equal(actual.kind, 'none');
  else if (expected.length === 1) assert.deepEqual(actual, { kind: 'unique', solution: expected[0] });
  else assert.deepEqual(actual, { kind: 'multiple', solutions: expected.slice(0, 2) });
  counts[actual.kind]++;
  return actual;
}

let seed = 430781;
function random(max) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor(seed / 2 ** 32 * max);
}

for (const n of [1, 2, 3, 4, 5, 6]) {
  const permutations = nonTouchingPermutations(n);
  for (let trial = 0; trial < 100; trial++) {
    const regions = Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) =>
      r === c ? r : random(n)));
    compare(regions, permutations);
    const marks = regions.map(row => row.map(() => Math.max(0, random(9) - 6)));
    compare(regions, permutations, marks);
  }
}

const nine = nonTouchingPermutations(9);
assert.equal(nine.length, 47_622);
const example = decodeBoardCode('AAAAAAAADQ6DrOm-Gq666xbQjR1o8bIAFIrav6-HF40V');
const board = Array.from({ length: 9 }, (_, r) => example.slice(r * 9, (r + 1) * 9));
assert.equal(compare(board, nine).kind, 'unique');
const emptyRows = board.map(row => row.map(() => 0));
emptyRows[0][0] = emptyRows[0][8] = 1;
assert.equal(compare(board, nine, emptyRows).kind, 'none');
assert.deepEqual(parseBoard('A B\nA B'), { regions: [[0, 1], [0, 1]], labels: ['A', 'B'] });
assert.deepEqual(parseBoard('１１\n２２').regions, [[0, 0], [1, 1]]);
assert.throws(() => parseBoard('AA\nAA'));
assert.throws(() => solveExact([[0, 1]]));
console.log(counts);
