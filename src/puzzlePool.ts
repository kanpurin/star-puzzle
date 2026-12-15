import { meetsTopDifficulty } from './difficulty.ts';
import { loadSharedPuzzle, TOP_DIFFICULTY, type VerifiedPuzzle } from './generator.ts';
import {
  decodeBoardCode, distanceFromRecentBorders, MIN_BOUNDARY_CHANGES,
  puzzleBorders, puzzleLayoutKey, RECENT_LAYOUT_COUNT,
} from './shareCode.ts';
import { TOP_RESERVE_CODES } from './topReserves.ts';

const HISTORY_KEY = 'star-puzzle.shown.v1';
const HISTORY_LIMIT = 256;
const reserves = TOP_RESERVE_CODES.map(code => ({ code, key: puzzleLayoutKey(decodeBoardCode(code)!) }));

export class PuzzlePool {
  private worker: Worker | null = null;
  private pending: Promise<void> | null = null;
  private cached: VerifiedPuzzle | null = null;
  private verifiedReserves = new Map<string, VerifiedPuzzle>();
  private reserveIndex = Math.floor(Math.random() * reserves.length);
  private shown = new Set<string>();
  private lastSolution = '';

  constructor() {
    try {
      this.worker = new Worker(new URL('./puzzleWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      // Verified reserve puzzles are also available without a worker.
    }
  }

  private readHistory(): void {
    try {
      const stored = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? 'null');
      if (!Array.isArray(stored?.layouts)) return;
      for (const key of stored.layouts) {
        if (typeof key === 'string' && /^[0-8]{81}$/.test(key)) this.shown.add(key);
      }
      if (typeof stored.solution === 'string') this.lastSolution = stored.solution;
    } catch {
      // The in-memory history still works if storage is unavailable.
    }
  }

  private remember(puzzle: VerifiedPuzzle): VerifiedPuzzle {
    this.shown.add(puzzleLayoutKey(puzzle.flatRegions));
    this.lastSolution = puzzle.solutionCols.join('');
    const layouts = [...this.shown].slice(-HISTORY_LIMIT);
    this.shown = new Set(layouts);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify({ layouts, solution: this.lastSolution }));
    } catch {
      // Keep tracking displayed puzzles for the current page.
    }
    return puzzle;
  }

  private recentBorders(): string[] {
    return [...this.shown].slice(-RECENT_LAYOUT_COUNT).map(puzzleBorders);
  }

  private prefetch(): Promise<void> {
    if (this.pending) return this.pending;
    const worker = this.worker;
    if (!worker || this.cached) return Promise.resolve();
    const task = new Promise<VerifiedPuzzle | null>(resolve => {
      const finish = (puzzle: VerifiedPuzzle | null) => {
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        resolve(puzzle);
      };
      const onMessage = ({ data }: MessageEvent<VerifiedPuzzle | null>) => finish(data);
      const onError = () => {
        worker.terminate();
        this.worker = null;
        finish(null);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      try {
        worker.postMessage([...this.shown]);
      } catch {
        onError();
      }
    });
    this.pending = task.then(puzzle => {
      this.pending = null;
      if (puzzle?.difficulty === TOP_DIFFICULTY && meetsTopDifficulty(puzzle.trace)) this.cached = puzzle;
    });
    return this.pending;
  }

  private takeReserve(): VerifiedPuzzle | null {
    const recent = this.recentBorders();
    const candidates = Array.from({ length: reserves.length }, (_, offset) => {
      const index = (this.reserveIndex + offset) % reserves.length;
      const { code, key } = reserves[index];
      return { index, code, key, distance: distanceFromRecentBorders(key, recent) };
    }).filter(({ key, distance }) => !this.shown.has(key) && distance >= MIN_BOUNDARY_CHANGES);
    candidates.sort((a, b) => b.distance - a.distance);
    let fallback: { index: number; puzzle: VerifiedPuzzle } | undefined;
    for (const { index, code } of candidates) {
      const puzzle = this.verifiedReserves.get(code) ?? loadSharedPuzzle(code);
      if (puzzle?.difficulty !== TOP_DIFFICULTY || !meetsTopDifficulty(puzzle.trace)) continue;
      this.verifiedReserves.set(code, puzzle);
      fallback ??= { index, puzzle };
      if (puzzle.solutionCols.join('') !== this.lastSolution) {
        fallback = { index, puzzle };
        break;
      }
    }
    if (!fallback) return null;
    this.reserveIndex = (fallback.index + 1) % reserves.length;
    return fallback.puzzle;
  }

  private takeCached(): VerifiedPuzzle | null {
    const puzzle = this.cached;
    this.cached = null;
    if (!puzzle) return null;
    const key = puzzleLayoutKey(puzzle.flatRegions);
    if (this.shown.has(key) || distanceFromRecentBorders(key, this.recentBorders()) < MIN_BOUNDARY_CHANGES) return null;
    return puzzle;
  }

  async take(): Promise<VerifiedPuzzle> {
    this.readHistory();
    let puzzle = this.takeCached();
    if (!puzzle) {
      puzzle = this.takeReserve();
    } else if (puzzle.solutionCols.join('') === this.lastSolution) {
      const alternative = this.takeReserve();
      if (alternative) {
        this.cached = puzzle;
        puzzle = alternative;
      }
    }
    for (let batch = 0; !puzzle && this.worker && batch < 3; batch++) {
      await this.prefetch();
      this.readHistory();
      puzzle = this.takeCached();
    }
    if (!puzzle) throw new Error('No unseen top-tier puzzle is ready');
    this.remember(puzzle);
    void this.prefetch();
    return puzzle;
  }
}
