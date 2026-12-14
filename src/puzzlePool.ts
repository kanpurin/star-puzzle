// Modified: the game serves only the highest solver tier, including fallback boards.
import { meetsTopDifficulty } from './difficulty.ts';
import { loadSharedPuzzle, TOP_DIFFICULTY, type VerifiedPuzzle } from './generator.ts';
import { encodeBoardCode } from './shareCode.ts';
import { TOP_RESERVE_CODES } from './topReserves.ts';

export class PuzzlePool {
  private worker: Worker | null = null;
  private generating = false;
  private cached: VerifiedPuzzle | null = null;
  private verifiedReserves = new Map<string, VerifiedPuzzle>();
  private reserveIndex = Math.floor(Math.random() * TOP_RESERVE_CODES.length);
  private lastCode: string | null = null;

  constructor() {
    try {
      this.worker = new Worker(new URL('./puzzleWorker.ts', import.meta.url), { type: 'module' });
      this.worker.addEventListener('message', ({ data }: MessageEvent<VerifiedPuzzle | null>) => {
        this.generating = false;
        if (data === null) return;
        if (data.difficulty !== TOP_DIFFICULTY || !meetsTopDifficulty(data.trace)) {
          this.stopWorker();
          return;
        }
        this.cached = data;
      });
      this.worker.addEventListener('error', () => this.stopWorker());
    } catch {
      this.stopWorker();
    }
  }

  private stopWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    this.generating = false;
  }

  private takeReserve(): VerifiedPuzzle {
    for (let attempt = 0; attempt < TOP_RESERVE_CODES.length; attempt++) {
      const code = TOP_RESERVE_CODES[this.reserveIndex];
      this.reserveIndex = (this.reserveIndex + 1) % TOP_RESERVE_CODES.length;
      if (code === this.lastCode) continue;

      const cached = this.verifiedReserves.get(code);
      if (cached) return cached;

      const puzzle = loadSharedPuzzle(code);
      if (puzzle?.difficulty === TOP_DIFFICULTY && meetsTopDifficulty(puzzle.trace)) {
        this.verifiedReserves.set(code, puzzle);
        return puzzle;
      }
    }
    throw new Error('No verified top-tier reserve puzzle is available');
  }

  take(): VerifiedPuzzle {
    const cached = this.cached;
    this.cached = null;
    if (this.worker && !this.generating) {
      try {
        this.worker.postMessage('generate');
        this.generating = true;
      } catch {
        this.stopWorker();
      }
    }

    const puzzle = cached && encodeBoardCode(cached.flatRegions) !== this.lastCode
      ? cached
      : this.takeReserve();
    this.lastCode = encodeBoardCode(puzzle.flatRegions);
    return puzzle;
  }
}
