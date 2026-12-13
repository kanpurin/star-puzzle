// Modified: serve a curated hard board immediately, then prefetch hard puzzles.
import { loadSharedPuzzle, type Difficulty, type VerifiedPuzzle } from "./generator.ts";

interface WorkerResponse {
  id: number;
  difficulty: Difficulty;
  puzzle: VerifiedPuzzle;
}

const ALL_DIFFS: readonly Difficulty[] = ["hard"];

const RESERVE: Record<Difficulty, string[]> = {
  peko: [
    "AKMEnOCj1RC85VwjbOdDvWT1z9U142dFAT-98lki8n2N",
    "AQ_rma6BwR4KPbsWEPqzqBogp2OSMJR3N982q84bxDhH",
    "AGzAHelyl9gw0tltQ7hTXThi6w12YQqjsI-N8DBJCW7t",
  ],
  easy: [
    "AbKj4acguVRsvcnNLaCoileU6d8o3aBSkXEvRq4IG_i1",
    "AbKmKXUUuDK66j5pM36KdkUHQmjE_k-9A0RBs-Hmh3AT",
    "ANlbe70VbL2uIk-X3AexCXOF8sM5OXedhM9MXAC4ltt9",
  ],
  normal: [
    "AQ-yQKQxuZhOaB9wW5C6sUcNAGeVTRBWPSNpttcxCcOi",
    "AKMKlJHSvKIPN-PwS36uZW0j_IWAhP3sc_RlE2c-JsHJ",
    "AGytvd6Yk-0hWMmpxxQdNYFfGxfLcyuLxA3pTKZ-2sib",
  ],
  hard: [
    "AAByfcxjMTVQhZrbUJ6FesPhBuzRQD9fMlMXki-ggn1F",
    "AbK29uhHHFlI7fEBffCzopGPVTB7C3HDviHNF5zBWTfg",
    "AGyHlFpeJyajpbdvjz4fXs9JBjsmdyyI6xXjID_mOrEe",
    "AbK2QoEeTE20IkJ983Xeq0fDK75f4Fe2FKt2nc4DApf6",
    "AAABT0B-lG46NuwXvOYQesy27zC_Qxs6DDqpPJLxWFAB",
    "AUICzUZ6jCRbIMfrdjvjTvvHbkIzAf3gekzRze8oPDG3",
    "AXxf3DKHEvkDvzfseIWtUCYfr03xc4-gezcQWGHnhbBK",
    "AN9j9Tk1pYIJ2GW-yNJWSIpZq71rChkVkIQDZY4goSgv",
    "AKNkAXgD4CgZ8LB2WoCO99qPGNc4y4Yu73pHZEyAqgKt",
    "AQ-yU-e4-krSICshxxTa3r-q5nC7PEm-JPvy6AcwXNvk",
    "AUICyuwe2DCjpvjZPjMbcKNL8QRPemWN8fCRn-Yu1o23",
  ],
  pekora: [
    "AQ_Fb0364shOpYOiEG6EniCIj-dCn4ot2uQpwlinc5pr",
    "ANn-vd2ujtw6hynR02C0OIg5TAE4uYXY1CQ0mp_4k1K6",
    "ARW8AagiAYZz2FSqRwIpUo3zboQj-7Yh6iV6dc5IH6Q0",
  ],
};

const MAX_WAIT_MS = 2500;

/**
 * Background puzzle pool backed by a dedicated Web Worker.
 * Keeps exact-level verified puzzles pre-generated off the main thread so
 * switching difficulties or pressing "New Puzzle" feels instantaneous.
 */
export class PuzzlePool {
  private worker: Worker | null = null;
  private cache: Record<Difficulty, VerifiedPuzzle[]> = {
    peko: [],
    easy: [],
    normal: [],
    hard: [],
    pekora: [],
  };
  private waiters: Record<Difficulty, ((p: VerifiedPuzzle) => void)[]> = {
    peko: [],
    easy: [],
    normal: [],
    hard: [],
    pekora: [],
  };
  private active: Difficulty | null = null;
  private reserveIndex = new Map<Difficulty, number>();
  private nextId = 1;
  private currentPriority: Difficulty = "hard";

  constructor() {
    this.createWorker();
  }

  private createWorker(): void {
    try {
      const worker = new Worker(new URL("./puzzleWorker.ts", import.meta.url), { type: "module" });
      this.worker = worker;
      worker.addEventListener("message", (e: MessageEvent<WorkerResponse>) => {
        if (worker === this.worker) this.onWorkerResult(e.data);
      });
      worker.addEventListener("error", () => {
        if (worker !== this.worker) return;
        worker.terminate();
        this.worker = null;
        this.active = null;
        this.flushWaitersSync();
      });
    } catch {
      this.worker = null;
    }
  }

  private reserve(diff: Difficulty): VerifiedPuzzle {
    const codes = RESERVE[diff];
    const index = this.reserveIndex.get(diff) ?? Math.floor(Math.random() * codes.length);
    this.reserveIndex.set(diff, (index + 1) % codes.length);
    const puzzle = loadSharedPuzzle(codes[index]);
    if (!puzzle || puzzle.difficulty !== diff) throw new Error("Invalid reserve puzzle");
    return puzzle;
  }

  hasCached(diff: Difficulty): boolean {
    return this.cache[diff].length > 0;
  }

  async take(diff: Difficulty): Promise<VerifiedPuzzle> {
    this.currentPriority = diff;
    const cached = this.cache[diff].shift();
    if (cached) {
      this.scheduleNext();
      return cached;
    }

    if (diff === "hard" && !this.reserveIndex.has(diff)) {
      const puzzle = this.reserve(diff);
      this.scheduleNext();
      return puzzle;
    }

    if (this.worker && this.active && this.active !== diff && !this.waiters[this.active].length) {
      this.worker.terminate();
      this.active = null;
      this.createWorker();
    }
    if (!this.worker) return this.reserve(diff);

    return new Promise<VerifiedPuzzle>((resolve) => {
      const deliver = (puzzle: VerifiedPuzzle) => {
        clearTimeout(timer);
        resolve(puzzle);
      };
      const timer = setTimeout(() => {
        const index = this.waiters[diff].indexOf(deliver);
        if (index < 0) return;
        this.waiters[diff].splice(index, 1);
        resolve(this.reserve(diff));
      }, MAX_WAIT_MS);
      this.waiters[diff].push(deliver);
      this.scheduleNext();
    });
  }

  warmAll(priority: Difficulty = "normal"): void {
    this.currentPriority = priority;
    this.scheduleNext();
  }

  private onWorkerResult(res: WorkerResponse): void {
    this.active = null;
    const waiter = this.waiters[res.difficulty].shift();
    if (waiter) {
      waiter(res.puzzle);
    } else {
      this.cache[res.difficulty].push(res.puzzle);
    }
    this.scheduleNext();
  }

  private flushWaitersSync(): void {
    for (const diff of ALL_DIFFS) {
      while (this.waiters[diff].length > 0) {
        const w = this.waiters[diff].shift()!;
        w(this.reserve(diff));
      }
    }
  }

  private pickNextDifficulty(): Difficulty | null {
    // 1. Any difficulty with an active UI waiter takes top priority
    if (this.waiters[this.currentPriority].length > 0) return this.currentPriority;
    for (const d of ALL_DIFFS) {
      if (this.waiters[d].length > 0) return d;
    }
    // 2. Ensure at least 1 prefetched puzzle for the active difficulty, then the others
    if (this.cache[this.currentPriority].length < 1) return this.currentPriority;
    for (const d of ALL_DIFFS) {
      if (this.cache[d].length < 1) return d;
    }
    return null;
  }

  private scheduleNext(): void {
    if (!this.worker || this.active) return;
    const nextDiff = this.pickNextDifficulty();
    if (!nextDiff) return;
    this.active = nextDiff;
    this.worker.postMessage({ id: this.nextId++, difficulty: nextDiff });
  }
}

