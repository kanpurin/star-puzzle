// Region growth and repair propose candidates. The Lean solver verifies each
// generated or shared puzzle, including its solution and difficulty.
// Modified: rank boundary edits and select hard boards by the deduction trace.

import {
  Pekopuzzle,
  type Pekopuzzle_ApiAction,
  type Pekopuzzle_ApiGroup,
} from "./_lean/Pekopuzzle/Api.ts";
import { UI_STRINGS, type Lang } from "./i18n.ts";
import { decodeBoardCode, solutionFamilyKey } from "./shareCode.ts";
import { hardPuzzleScore, IDEAL_HARD_SCORE, meetsTopDifficulty, profileTrace } from "./difficulty.ts";
import { findPairDeduction, type PairDeduction } from "./pairDeduction.ts";
import { findBugPlusOne, type BugPlusOne } from "./bugPlusOne.ts";
import { solveWithRegionPairs, type ExtendedStep } from "./extendedSolver.ts";
import { EXCLUDED, findSolutions, PLACED, solveExact, UNKNOWN } from "./exactSolver.ts";
import { TOP_RESERVE_CODES } from "./topReserves.ts";

export const SIZE = 9;

export { EXCLUDED, PLACED, UNKNOWN } from "./exactSolver.ts";
export const ENHANCED_HINT_LEVEL = 6;

export type Difficulty = "peko" | "easy" | "normal" | "hard" | "pekora";
export const TOP_DIFFICULTY = "pekora" satisfies Difficulty;

export interface RegionMeta {
  id: number;
  code: string;
  name: string;
  color: string;
}

export type ColorTheme = "pastel" | "cud";

// Default modern airy pastel 9-color palette
export const PASTEL_REGIONS: readonly RegionMeta[] = [
  { id: 0, code: "R", name: "Coral", color: "#f7b2ad" },
  { id: 1, code: "O", name: "Apricot", color: "#fcd1a1" },
  { id: 2, code: "Y", name: "Yellow", color: "#faeaa0" },
  { id: 3, code: "L", name: "Lime", color: "#cde9a8" },
  { id: 4, code: "G", name: "Mint", color: "#a6e3d3" },
  { id: 5, code: "C", name: "Sky Blue", color: "#b0defa" },
  { id: 6, code: "B", name: "Periwinkle", color: "#bfc9fa" },
  { id: 7, code: "V", name: "Lavender", color: "#e1bcf7" },
  { id: 8, code: "P", name: "Pink", color: "#fbcbe0" },
];

// Color Universal Design (CUD) 9-color palette optimized across Normal / P / D / T vision
// (Machado 2009 simulation, CIEDE2000 min ΔE00 >= 12.0 for every CVD type, >= 20.6 normal)
export const CUD_REGIONS: readonly RegionMeta[] = [
  { id: 0, code: "R", name: "Red", color: "#d8534c" },
  { id: 1, code: "O", name: "Orange", color: "#f58d42" },
  { id: 2, code: "Y", name: "Yellow", color: "#f1e67a" },
  { id: 3, code: "G", name: "Green", color: "#49c987" },
  { id: 4, code: "C", name: "Sky Blue", color: "#a4dff8" },
  { id: 5, code: "B", name: "Blue", color: "#6799e5" },
  { id: 6, code: "V", name: "Purple", color: "#8b5bc2" },
  { id: 7, code: "P", name: "Pink", color: "#ecabbe" },
  { id: 8, code: "W", name: "Ivory", color: "#f7f5ec" },
];

export const COLOR_THEMES: Record<ColorTheme, { regions: readonly RegionMeta[] }> = {
  pastel: { regions: PASTEL_REGIONS },
  cud: { regions: CUD_REGIONS },
};

let activeColorTheme: ColorTheme = "pastel";

export function getActiveColorTheme(): ColorTheme {
  return activeColorTheme;
}

export function setActiveColorTheme(theme: ColorTheme): void {
  activeColorTheme = theme;
}

export function getRegionMeta(idx: number): RegionMeta | undefined {
  return COLOR_THEMES[activeColorTheme].regions[idx];
}

export const DIFFICULTY_CONFIG: Record<
  Difficulty,
  { minLevel: number; maxLevel: number }
> = {
  peko: { minLevel: 1, maxLevel: 1 },
  easy: { minLevel: 2, maxLevel: 2 },
  normal: { minLevel: 3, maxLevel: 3 },
  hard: { minLevel: 4, maxLevel: 4 },
  pekora: { minLevel: 5, maxLevel: 5 },
};

export interface VerifiedPuzzle {
  regionGrid: number[][];
  flatRegions: number[];
  solutionCols: number[];
  maxLevelUsed: number;
  trace: Pekopuzzle_ApiAction[];
  extendedSteps?: ExtendedStep[];
  difficulty: Difficulty;
}

type Cell = [number, number];

export type HumanHint = {
  targets: [Cell, ...Cell[]];
  premiseCells: Cell[];
  scopeCells: Cell[];
} & (
  | { kind: "mistakeX"; action?: never }
  | { kind: "mistakeStar"; action?: never }
  | { kind: "deduction"; action: Pekopuzzle_ApiAction }
  | { kind: "regionPair"; deduction: PairDeduction; action?: never }
  | { kind: "bugPlusOne"; deduction: BugPlusOne; action?: never }
  | { kind: "exactPlacement"; action?: never }
);

export interface LastPlayerMove {
  r: number;
  c: number;
  mark: 1 | 2;
  prevState: number[][];
}

export interface ExplanationStepHighlight {
  action: Pekopuzzle_ApiAction;
  target: [number, number];
  premiseCells: [number, number][];
  scopeCells: [number, number][];
}

export interface MoveExplanation {
  kind: "mistakeX" | "direct" | "chain" | "undetermined";
  move: LastPlayerMove;
  level: number | null;
  steps: ExplanationStepHighlight[];
}

function groupCells(regionGrid: number[][], g: Pekopuzzle_ApiGroup): [number, number][] {
  const n = regionGrid.length;
  const kind = Number(g.kind);
  const idx = Number(g.idx);
  const idx2 = Number(g.idx2 ?? 0);
  const out: [number, number][] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (
        (kind === 0 && r === idx) ||
        (kind === 1 && c === idx) ||
        (kind === 2 && regionGrid[r][c] === idx) ||
        (kind === 3 && r >= idx && r <= idx + 1 && c >= idx2 && c <= idx2 + 1)
      ) {
        out.push([r, c]);
      }
    }
  }
  return out;
}

function computeActionHighlights(
  regionGrid: number[][],
  boardState: number[][],
  act: Pekopuzzle_ApiAction,
  targets: [number, number][],
): { premiseCells: [number, number][]; scopeCells: [number, number][] } {
  const rule = Number(act.rule);
  const premiseSet = new Set<string>();
  const scopeSet = new Set<string>();
  const targetSet = new Set(targets.map(([r, c]) => `${r},${c}`));

  const addCells = (
    dest: Set<string>,
    g: Pekopuzzle_ApiGroup,
    onlyNonExcluded: boolean,
  ) => {
    for (const [r, c] of groupCells(regionGrid, g)) {
      if (onlyNonExcluded && boardState[r][c] === EXCLUDED) continue;
      if (!targetSet.has(`${r},${c}`)) {
        dest.add(`${r},${c}`);
      }
    }
  };

  if (rule === 0) {
    // Forced single placement: frame the whole group so the single open cell stands out
    for (const g of act.groups1) addCells(scopeSet, g, false);
  } else if (rule === 1) {
    // Conflict with a placed Pekora: premise is the placed Pekora itself
    premiseSet.add(`${Number(act.fromRow)},${Number(act.fromCol)}`);
  } else if (rule === 2 || rule === 4 || rule === 5) {
    // Group containment / Hall / Mixed Hall: open candidates of groups1 are premise; groups2 is scope
    for (const g of act.groups1) addCells(premiseSet, g, true);
    for (const g of act.groups2) addCells(scopeSet, g, false);
  } else if (rule === 3 || rule === 6) {
    // Common 8-neighbor / common conflict: open candidates of groups1 are premise
    for (const g of act.groups1) addCells(premiseSet, g, true);
  }

  const toCoords = (set: Set<string>): [number, number][] =>
    [...set].map((k) => {
      const [r, c] = k.split(",").map(Number);
      return [r, c];
    });

  return {
    premiseCells: toCoords(premiseSet),
    scopeCells: toCoords(scopeSet),
  };
}

export function findHumanHint(
  regionGrid: number[][],
  flatRegions: number[],
  playerStateGrid: number[][],
  solutionCols: number[],
  maxLevel = 5,
): HumanHint | null {
  const n = regionGrid.length;
  for (let r = 0; r < n; r++) {
    const sc = solutionCols[r];
    const wrongColumn = playerStateGrid[r].findIndex((mark, c) => mark === PLACED && c !== sc);
    if (wrongColumn >= 0) {
      return { kind: "mistakeStar", targets: [[r, wrongColumn]], premiseCells: [], scopeCells: [] };
    }
    if (playerStateGrid[r][sc] === EXCLUDED) {
      return {
        kind: "mistakeX",
        targets: [[r, sc]],
        premiseCells: [],
        scopeCells: [],
      };
    }
  }

  if (maxLevel >= ENHANCED_HINT_LEVEL) {
    const bug = findBugPlusOne(regionGrid, playerStateGrid);
    if (bug) {
      const premises = new Map<string, Cell>();
      for (const cells of bug.alternatives) for (const cell of cells) premises.set(cell.join(","), cell);
      return { kind: "bugPlusOne", deduction: bug, targets: [bug.target], premiseCells: [...premises.values()], scopeCells: [] };
    }
  }
  const batch = Pekopuzzle.findHintBatchFlat(n, Math.min(maxLevel, 5), flatRegions, playerStateGrid.flat());
  if (maxLevel >= ENHANCED_HINT_LEVEL && (!batch?.targets.length || Number(batch.action.level) >= 5)) {
    const deduction = findPairDeduction(regionGrid, playerStateGrid);
    if (deduction && (!batch?.targets.length || (deduction.pairs.length <= 4 && deduction.targets.length >= batch.targets.length))) {
      const cells = new Map<string, Cell>();
      for (const pair of deduction.pairs) {
        for (const cell of pair) cells.set(cell.join(","), cell);
      }
      return { kind: "regionPair", deduction, targets: deduction.targets, premiseCells: [...cells.values()], scopeCells: [] };
    }
  }
  if (!batch?.targets.length) {
    if (maxLevel < ENHANCED_HINT_LEVEL) return null;
    const exact = solveExact(regionGrid, playerStateGrid);
    if (exact.kind !== "unique") return null;
    const r = exact.solution.findIndex((c, row) => playerStateGrid[row][c] === UNKNOWN);
    return r < 0 ? null : {
      kind: "exactPlacement", targets: [[r, exact.solution[r]]], premiseCells: [], scopeCells: [],
    };
  }

  const act = batch.action;
  const [first, ...rest] = batch.targets;
  if (!first) return null;
  const toCell = (t: typeof first): Cell => [Number(t.row), Number(t.col)];
  const targets: HumanHint["targets"] = [toCell(first), ...rest.map(toCell)];

  const { premiseCells, scopeCells } = computeActionHighlights(
    regionGrid,
    playerStateGrid,
    act,
    targets,
  );

  return {
    kind: "deduction",
    action: act,
    targets,
    premiseCells,
    scopeCells,
  };
}

export function explainPlayerMove(
  regionGrid: number[][],
  flatRegions: number[],
  solutionCols: number[],
  move: LastPlayerMove,
): MoveExplanation {
  if (move.mark === EXCLUDED && solutionCols[move.r] === move.c) {
    return {
      kind: "mistakeX",
      move,
      level: null,
      steps: [],
    };
  }

  const n = regionGrid.length;
  const res = Pekopuzzle.explainMoveFlat(
    n,
    flatRegions,
    move.prevState.flat(),
    move.r,
    move.c,
    move.mark,
  );
  const mode = Number(res.mode);
  if (mode === 0 || res.steps.length === 0) {
    return {
      kind: "undetermined",
      move,
      level: null,
      steps: [],
    };
  }

  const simState = move.prevState.map((row) => row.slice());
  simState[move.r][move.c] = UNKNOWN;
  const steps: ExplanationStepHighlight[] = [];
  for (const act of res.steps) {
    const target: [number, number] = [Number(act.targetRow), Number(act.targetCol)];
    const { premiseCells, scopeCells } = computeActionHighlights(regionGrid, simState, act, [
      target,
    ]);
    steps.push({ action: act, target, premiseCells, scopeCells });
    simState[target[0]][target[1]] = Number(act.rule) === 0 ? PLACED : EXCLUDED;
  }

  return {
    kind: mode === 1 ? "direct" : "chain",
    move,
    level: Number(res.level),
    steps,
  };
}

function shuffle<T>(arr: readonly T[]): T[] {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateValidSolution(n = SIZE): number[] {
  const posByRow = Array<number>(n).fill(-1);
  const usedCol = Array<boolean>(n).fill(false);

  function backtrack(r: number): boolean {
    if (r === n) return true;
    const cols = shuffle([...Array(n).keys()]);
    for (const c of cols) {
      if (usedCol[c]) continue;
      if (r > 0 && Math.abs(posByRow[r - 1] - c) <= 1) continue;
      posByRow[r] = c;
      usedCol[c] = true;
      if (backtrack(r + 1)) return true;
      usedCol[c] = false;
      posByRow[r] = -1;
    }
    return false;
  }

  backtrack(0);
  return posByRow;
}

type RegionProfile = "peko" | "standard" | "compact";

// Region size caps per profile. The "peko" profile seeds one or two single-cell
// regions so an empty board always offers a Lv1 forced single to start from.
const REGION_CAPS: Record<RegionProfile, readonly (readonly number[])[]> = {
  peko: [
    [1, 1, 2, 3, 5, 8, 12, 20, 29],
    [1, 2, 2, 3, 5, 8, 13, 18, 29],
  ],
  standard: [[2, 3, 4, 6, 8, 10, 12, 15, 21]],
  compact: [[4, 5, 6, 7, 9, 10, 12, 13, 15]],
};

function generateConnectedRegions(
  n: number,
  solCols: number[],
  profile: RegionProfile = "standard",
): number[][] {
  const compact = profile === "compact";
  const grid = Array.from({ length: n }, () => Array<number>(n).fill(-1));
  const regOrder = shuffle([...Array(n).keys()]);
  const capSets = REGION_CAPS[profile];
  const caps = shuffle([...capSets[Math.floor(Math.random() * capSets.length)]]);
  const counts = Array<number>(n).fill(1);
  const targetCap = Array<number>(n).fill(9);

  for (let r = 0; r < n; r++) {
    const reg = regOrder[r];
    grid[r][solCols[r]] = reg;
    targetCap[reg] = caps[r % caps.length];
  }

  const dirs: readonly [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  let unassigned = n * n - n;
  while (unassigned > 0) {
    const active = shuffle(regOrder.filter((reg) => counts[reg] < targetCap[reg]));
    // Once every cap is reached, keep single-cell starter regions intact.
    const pool =
      active.length > 0 ? active : shuffle(regOrder.filter((reg) => targetCap[reg] > 1));
    let progressed = false;

    for (const reg of pool) {
      const frontier: { r: number; c: number; penalty: number }[] = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (grid[r][c] !== reg) continue;
          for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] === -1) {
              let sameAdj = 0;
              for (const [ar, ac] of dirs) {
                const rr = nr + ar;
                const cc = nc + ac;
                if (rr >= 0 && rr < n && cc >= 0 && cc < n && grid[rr][cc] === reg) sameAdj++;
              }
              const penalty = compact ? (sameAdj >= 2 ? 0 : 1) : sameAdj >= 2 ? 1 : 0;
              frontier.push({ r: nr, c: nc, penalty });
            }
          }
        }
      }
      if (frontier.length > 0) {
        frontier.sort((a, b) => a.penalty - b.penalty);
        const bestPen = frontier[0].penalty;
        const picks = frontier.filter((x) => x.penalty === bestPen);
        const pick = picks[Math.floor(Math.random() * picks.length)];
        grid[pick.r][pick.c] = reg;
        counts[reg]++;
        unassigned--;
        progressed = true;
        break;
      }
    }

    if (!progressed) {
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (grid[r][c] !== -1) continue;
          // Prefer growing regions whose cap exceeds 1 so single-cell starter
          // regions are not absorbed; fall back to any assigned neighbor.
          let fallback = -1;
          let chosen = -1;
          for (const [dr, dc] of shuffle(dirs)) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] !== -1) {
              const reg = grid[nr][nc];
              if (targetCap[reg] > 1) {
                chosen = reg;
                break;
              }
              if (fallback < 0) fallback = reg;
            }
          }
          if (chosen < 0) chosen = fallback;
          if (chosen >= 0) {
            grid[r][c] = chosen;
            counts[chosen]++;
            unassigned--;
          }
        }
      }
    }
  }

  return grid;
}

function isRegionConnected(grid: number[][], reg: number): boolean {
  const n = grid.length;
  let total = 0;
  let start: [number, number] | null = null;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c] === reg) {
        total++;
        if (!start) start = [r, c];
      }
    }
  }
  if (total === 0 || !start) return false;
  const seen = Array.from({ length: n }, () => Array<boolean>(n).fill(false));
  const queue: [number, number][] = [start];
  seen[start[0]][start[1]] = true;
  let visited = 0;
  const dirs: readonly [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    visited++;
    for (const [dr, dc] of dirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < n && nc >= 0 && nc < n && !seen[nr][nc] && grid[nr][nc] === reg) {
        seen[nr][nc] = true;
        queue.push([nr, nc]);
      }
    }
  }
  return visited === total;
}

export function findUpToTwoSolutions(regionGrid: number[][]): number[][] {
  return findSolutions(regionGrid, 2);
}

export function solutionFamilyForLayout(layout: string): string | null {
  const regions = Array.from({ length: SIZE }, (_, r) =>
    [...layout.slice(r * SIZE, (r + 1) * SIZE)].map(Number));
  const [solution] = findSolutions(regions, 1);
  return solution ? solutionFamilyKey(solution) : null;
}

function repairTowardUnique(regionGrid: number[][], solCols: number[]): boolean {
  const n = regionGrid.length;
  const dirs: readonly [number, number][] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];

  const seen = new Set([regionGrid.flat().join(',')]);
  for (let step = 0; step < 28; step++) {
    const sols = findSolutions(regionGrid, 6);
    if (sols.length === 1) return true;
    if (sols.length === 0) return false;

    // Recoloring a cell breaks every sampled solution using it: the destination
    // region already contains another star in each of those solutions.
    const affected = Array<number>(n * n).fill(0);
    for (const solution of sols) {
      solution.forEach((c, r) => {
        if (c !== solCols[r]) affected[r * n + c]++;
      });
    }
    const cells = shuffle([...affected.keys()].filter((k) => k % n !== solCols[Math.floor(k / n)]));
    cells.sort((a, b) => affected[b] - affected[a]);
    let changed = false;
    for (const k of cells) {
      const r = Math.floor(k / n);
      const c = k % n;
      const oldReg = regionGrid[r][c];
      const tried = new Set([oldReg]);
      for (const [dr, dc] of shuffle(dirs)) {
        const nr = r + dr;
        const nc = c + dc;
        const newReg = regionGrid[nr]?.[nc];
        if (newReg === undefined || tried.has(newReg)) continue;
        tried.add(newReg);
        regionGrid[r][c] = newReg;
        if (isRegionConnected(regionGrid, oldReg)) {
          const key = regionGrid.flat().join(',');
          if (!seen.has(key)) {
            seen.add(key);
            changed = true;
            break;
          }
        }
        regionGrid[r][c] = oldReg;
      }
      if (changed) break;
    }
    if (!changed) break;
  }

  return findUpToTwoSolutions(regionGrid).length === 1;
}

export interface MoveAward {
  level: number;
  points: number;
  label: string;
}

export interface RankInfo {
  title: string;
  nextPoints: number | null;
}

const RANK_THRESHOLDS: readonly number[] = [0, 50, 150, 400, 800, 1500];

export function getRankInfo(totalPoints: number, lang: Lang = "en"): RankInfo {
  let idx = 0;
  for (let i = 0; i < RANK_THRESHOLDS.length; i++) {
    if (totalPoints >= RANK_THRESHOLDS[i]) idx = i;
  }
  const next = idx + 1 < RANK_THRESHOLDS.length ? RANK_THRESHOLDS[idx + 1] : null;
  const titles = UI_STRINGS[lang].rankTitles;
  return { title: titles[idx] ?? titles[0], nextPoints: next };
}

export function awardFromLevel(lv: number, mark: 1 | 2, lang: Lang = "en"): MoveAward {
  const labels = UI_STRINGS[lang].moveLabels;
  if (mark === 2) {
    if (lv === 1) return { level: 1, points: 1, label: "" };
    if (lv === 2) return { level: 2, points: 5, label: labels.exclude[2] };
    if (lv === 3) return { level: 3, points: 15, label: labels.exclude[3] };
    if (lv === 4) return { level: 4, points: 40, label: labels.exclude[4] };
    if (lv === 5) return { level: 5, points: 70, label: labels.exclude[5] };
    return { level: 0, points: 0, label: "" };
  }
  if (lv === 1) return { level: 1, points: 5, label: labels.place[1] };
  if (lv === 2) return { level: 2, points: 15, label: labels.place[2] };
  if (lv === 3) return { level: 3, points: 30, label: labels.place[3] };
  if (lv === 4) return { level: 4, points: 60, label: labels.place[4] };
  if (lv === 5) return { level: 5, points: 100, label: labels.place[5] };
  return { level: 0, points: 0, label: "" };
}

export const UNMARKED_CLEAR_CELL_POINTS = 10;
export const SPECIAL_CLEAR_BONUS_POINTS = 200;

export type ClearStyle = "normal" | "pekora-only" | "x-only";

export function computeClearBonus(
  difficulty: Difficulty,
  livesRemaining: number,
  hintsUsed: number,
  lang: Lang = "en",
  clearStyle: ClearStyle = "normal",
): { total: number; parts: string[] } {
  const base =
    difficulty === "pekora"
      ? 100
      : difficulty === "hard"
        ? 50
        : difficulty === "normal"
          ? 25
          : difficulty === "easy"
            ? 10
            : 5;
  const bonus = UI_STRINGS[lang].clearBonus;
  let total = base;
  const parts = [bonus.base(base)];
  if (livesRemaining === 3) {
    total += 15;
    parts.push(bonus.noMiss);
  }
  if (hintsUsed === 0) {
    total += 15;
    parts.push(bonus.noHint);
  }
  if (clearStyle === "pekora-only") {
    total += SPECIAL_CLEAR_BONUS_POINTS;
    parts.push(bonus.pekoraOnly(SPECIAL_CLEAR_BONUS_POINTS));
  } else if (clearStyle === "x-only") {
    total += SPECIAL_CLEAR_BONUS_POINTS;
    parts.push(bonus.xOnly(SPECIAL_CLEAR_BONUS_POINTS));
  }
  return { total, parts };
}

function verifyPuzzle(flatRegions: number[], maxLevel: number, mustMeetTopDifficulty = false): VerifiedPuzzle | null {
  const solved = Pekopuzzle.solveFlat(SIZE, maxLevel, flatRegions);
  if (!solved.solved) return null;
  if (mustMeetTopDifficulty && !meetsTopDifficulty(solved.trace)) return null;

  const regionGrid = Array.from({ length: SIZE }, (_, r) => flatRegions.slice(r * SIZE, (r + 1) * SIZE));
  const exact = solveExact(regionGrid);
  if (exact.kind !== "unique") return null;
  if (solved.solution.length !== exact.solution.length
    || !solved.solution.every((col, row) => Number(col) === exact.solution[row])) return null;

  const maxLevelUsed = Number(solved.maxLevelUsed);
  return {
    regionGrid,
    flatRegions,
    solutionCols: exact.solution,
    maxLevelUsed,
    trace: solved.trace,
    difficulty: difficultyFromMaxLevel(maxLevelUsed),
  };
}

// The fast sampler guides repairs. verifyPuzzle runs the certified uniqueness check.
export function generateCandidate(difficulty: Difficulty): number[][] | null {
  const profile: RegionProfile =
    difficulty === "peko"
      ? "peko"
      : difficulty === "hard" || difficulty === "pekora"
        ? "compact"
        : "standard";

  const solCols = generateValidSolution(SIZE);
  const regionGrid = generateConnectedRegions(SIZE, solCols, profile);
  return repairTowardUnique(regionGrid, solCols) ? regionGrid : null;
}

// Perturb a verified layout, sometimes allowing the solution itself to change.
function varyTopCandidate(preferredCodes: readonly string[]): number[][] | null {
  const preserveStars = preferredCodes.length > 0 && Math.random() < 0.75;
  const codes = preserveStars ? preferredCodes : TOP_RESERVE_CODES;
  const code = codes[Math.floor(Math.random() * codes.length)];
  const flat = decodeBoardCode(code);
  if (!flat) return null;
  const grid = Array.from({ length: SIZE }, (_, r) => flat.slice(r * SIZE, (r + 1) * SIZE));
  const [stars] = findSolutions(grid, 1);
  if (!stars) return null;
  const cells = Array.from({ length: SIZE * SIZE }, (_, i) => i);
  const edited = new Set<number>();
  const edits = Math.random() < 0.5
    ? 3 + Math.floor(Math.random() * 3)
    : 6 + Math.floor(Math.random() * 5);
  for (let edit = 0; edit < edits; edit++) {
    for (const index of shuffle(cells)) {
      const r = Math.floor(index / SIZE);
      const c = index % SIZE;
      if (edited.has(index) || (preserveStars && stars[r] === c)) continue;
      const from = grid[r][c];
      const neighbors = new Set([grid[r - 1]?.[c], grid[r + 1]?.[c], grid[r][c - 1], grid[r][c + 1]]);
      for (const to of shuffle([...neighbors])) {
        if (to === undefined || to === from) continue;
        grid[r][c] = to;
        if (!isRegionConnected(grid, from)) {
          grid[r][c] = from;
          continue;
        }
        edited.add(index);
        break;
      }
      if (edited.has(index)) break;
    }
    if (edited.size !== edit + 1) return null;
  }
  return grid;
}

export function generateVerifiedPuzzle(difficulty?: Difficulty): VerifiedPuzzle;
export function generateVerifiedPuzzle(difficulty: Difficulty, attemptLimit: number, exclude?: (flat: number[]) => boolean, excludedFamilies?: ReadonlySet<string>): VerifiedPuzzle | null;
export function generateVerifiedPuzzle(difficulty: Difficulty = "normal", attemptLimit = Infinity, exclude?: (flat: number[]) => boolean, excludedFamilies: ReadonlySet<string> = new Set()): VerifiedPuzzle | null {
  const cfg = DIFFICULTY_CONFIG[difficulty] ?? DIFFICULTY_CONFIG.normal;
  let best: VerifiedPuzzle | null = null;
  let bestScore = -Infinity;
  // Once there is a valid board, limit extra work even when ideal boards are rare.
  let remainingAttempts = 12;
  const screened = new Set<string>();
  const preferredCodes = difficulty === TOP_DIFFICULTY
    ? TOP_RESERVE_CODES.filter(code => {
      const family = solutionFamilyForLayout(decodeBoardCode(code)!.join(""));
      return family !== null && !excludedFamilies.has(family);
    }) : [];
  for (let attempt = 0; attempt < attemptLimit && (!best || remainingAttempts-- > 0); attempt++) {
    const regionGrid = difficulty === TOP_DIFFICULTY && attempt % 5 !== 4
      ? varyTopCandidate(preferredCodes) : generateCandidate(difficulty);
    if (!regionGrid) continue;
    const flatRegions = regionGrid.flat();
    if (exclude?.(flatRegions)) continue;
    if (cfg.minLevel >= 4) {
      if (screened.size >= 64) screened.clear();
      const key = flatRegions.join(",");
      if (screened.has(key)) continue;
      screened.add(key);
    }
    if (cfg.minLevel >= 4 && !Pekopuzzle.mayRequireHallFlat(SIZE, cfg.minLevel, flatRegions)) continue;
    const puzzle = verifyPuzzle(flatRegions, cfg.maxLevel, difficulty === TOP_DIFFICULTY);
    if (!puzzle || puzzle.maxLevelUsed < cfg.minLevel) continue;
    if (difficulty !== "hard") return puzzle;

    const score = hardPuzzleScore(profileTrace(puzzle.trace));
    if (score === IDEAL_HARD_SCORE) return puzzle;
    if (score > bestScore) {
      bestScore = score;
      best = puzzle;
    }
  }
  return best;
}

export function difficultyFromMaxLevel(maxLevelUsed: number): Difficulty {
  if (maxLevelUsed <= 1) return "peko";
  if (maxLevelUsed === 2) return "easy";
  if (maxLevelUsed === 3) return "normal";
  if (maxLevelUsed === 4) return "hard";
  return "pekora";
}

// Decode a 44-char shared board code and verify uniqueness + guess-free solvability in Lean.
export function loadSharedPuzzle(code: string): VerifiedPuzzle | null {
  const flatRegions = decodeBoardCode(code);
  return flatRegions ? verifyPuzzle(flatRegions, 5) : null;
}

/** A separately selectable puzzle with a verified BUG+1 deduction in its solution. */
export function loadBugPuzzle(code: string): VerifiedPuzzle | null {
  const flatRegions = decodeBoardCode(code);
  if (!flatRegions) return null;
  const regionGrid = Array.from({ length: SIZE }, (_, r) => flatRegions.slice(r * SIZE, (r + 1) * SIZE));
  const exact = solveExact(regionGrid);
  if (exact.kind !== "unique") return null;
  const extended = solveWithRegionPairs(regionGrid);
  if (!extended.solution || !extended.steps.some(step => step.kind === "bugPlusOne")
    || !extended.solution.every((col, r) => col === exact.solution[r])) return null;
  const trace = extended.steps.flatMap(step => step.kind === "lean" ? [step.action] : []);
  return { regionGrid, flatRegions, solutionCols: exact.solution, maxLevelUsed: ENHANCED_HINT_LEVEL,
    trace, extendedSteps: extended.steps, difficulty: TOP_DIFFICULTY };
}
