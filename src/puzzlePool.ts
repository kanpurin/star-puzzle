import { meetsTopDifficulty } from './difficulty.ts';
import { loadSharedPuzzle, solutionFamilyForLayout, TOP_DIFFICULTY, type VerifiedPuzzle } from './generator.ts';
import {
  decodeBoardCode, distanceFromRecentBorders, MIN_BOUNDARY_CHANGES,
  puzzleBorders, puzzleLayoutKey, RECENT_LAYOUT_COUNT, solutionFamilyKey,
} from './shareCode.ts';
import { TOP_RESERVE_CODES } from './topReserves.ts';

const HISTORY_KEY = 'star-puzzle.shown.v1';
const HISTORY_LIMIT = 256;
const reserves = TOP_RESERVE_CODES.map(code => {
  const key = puzzleLayoutKey(decodeBoardCode(code)!);
  return { code, key, family: solutionFamilyForLayout(key) };
});

export class PuzzlePool {
  private worker: Worker | null = null;
  private pending: Promise<void> | null = null;
  private cached: VerifiedPuzzle | null = null;
  private verifiedReserves = new Map<string, VerifiedPuzzle>();
  private reserveIndex = Math.floor(Math.random() * reserves.length);
  private shown = new Set<string>();
  private familyByLayout = new Map<string, string | null>();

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
    } catch {
      // The in-memory history still works if storage is unavailable.
    }
  }

  private remember(puzzle: VerifiedPuzzle): VerifiedPuzzle {
    this.shown.add(puzzleLayoutKey(puzzle.flatRegions));
    const layouts = [...this.shown].slice(-HISTORY_LIMIT);
    this.shown = new Set(layouts);
    for (const layout of this.familyByLayout.keys()) {
      if (!this.shown.has(layout)) this.familyByLayout.delete(layout);
    }
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify({ layouts, solution: puzzle.solutionCols.join('') }));
    } catch {
      // Keep tracking displayed puzzles for the current page.
    }
    return puzzle;
  }

  private recentBorders(): string[] {
    return [...this.shown].slice(-RECENT_LAYOUT_COUNT).map(puzzleBorders);
  }

  private recentFamilies(): Set<string> {
    return new Set([...this.shown].slice(-RECENT_LAYOUT_COUNT)
      .map(layout => this.layoutFamily(layout)).filter(family => family !== null));
  }

  private layoutFamily(layout: string): string | null {
    if (!this.familyByLayout.has(layout)) {
      this.familyByLayout.set(layout, solutionFamilyForLayout(layout));
    }
    return this.familyByLayout.get(layout) ?? null;
  }

  private familyLastSeen(): Map<string, number> {
    const ranks = new Map<string, number>();
    [...this.shown].forEach((layout, index) => {
      const family = this.layoutFamily(layout);
      if (family !== null) ranks.set(family, index);
    });
    return ranks;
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

  private takeReserve(ranks: ReadonlyMap<string, number>, beforeRank = Infinity): VerifiedPuzzle | null {
    const recent = this.recentBorders();
    const recentFamilies = this.recentFamilies();
    const candidates = Array.from({ length: reserves.length }, (_, offset) => {
      const index = (this.reserveIndex + offset) % reserves.length;
      const { code, key, family } = reserves[index];
      return { index, code, key, family, rank: ranks.get(family ?? '') ?? -1, distance: distanceFromRecentBorders(key, recent) };
    }).filter(({ key, family, distance }) => !this.shown.has(key) && family !== null
      && !recentFamilies.has(family) && distance >= MIN_BOUNDARY_CHANGES);
    candidates.sort((a, b) => a.rank - b.rank || b.distance - a.distance);
    for (const { index, code, rank } of candidates) {
      if (rank >= beforeRank) break;
      const puzzle = this.verifiedReserves.get(code) ?? loadSharedPuzzle(code);
      if (puzzle?.difficulty !== TOP_DIFFICULTY || !meetsTopDifficulty(puzzle.trace)) continue;
      this.verifiedReserves.set(code, puzzle);
      this.reserveIndex = (index + 1) % reserves.length;
      return puzzle;
    }
    return null;
  }

  private takeCached(): VerifiedPuzzle | null {
    const puzzle = this.cached;
    this.cached = null;
    if (!puzzle) return null;
    const key = puzzleLayoutKey(puzzle.flatRegions);
    if (this.shown.has(key) || distanceFromRecentBorders(key, this.recentBorders()) < MIN_BOUNDARY_CHANGES) return null;
    if (this.recentFamilies().has(solutionFamilyKey(puzzle.solutionCols))) return null;
    return puzzle;
  }

  async take(): Promise<VerifiedPuzzle> {
    this.readHistory();
    const ranks = this.familyLastSeen();
    const cached = this.takeCached();
    const rank = cached ? ranks.get(solutionFamilyKey(cached.solutionCols)) ?? -1 : Infinity;
    let puzzle = this.takeReserve(ranks, rank) ?? cached;
    if (cached && puzzle !== cached) this.cached = cached;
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
