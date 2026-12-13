import type { HumanHint, LastPlayerMove, MoveExplanation, VerifiedPuzzle } from "./generator.ts";
import {
  dispatchLogicRequest,
  type LogicWorkerRequest,
  type LogicWorkerResponse,
} from "./logicDispatch.ts";

interface QueuedTask {
  req: LogicWorkerRequest;
  resolve: (res: LogicWorkerResponse) => void;
}

/**
 * Dedicated off-main-thread client for Lean-verified move scoring, hints,
 * reverse-inference explanations, and shared board verification.
 * Interactive requests (hint, explain, loadShared) always run ahead of queued scoring tasks.
 */
export class LogicWorkerClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private inFlight: QueuedTask | null = null;
  private priorityQueue: QueuedTask[] = [];
  private classifyQueue: QueuedTask[] = [];
  private explanationCache: { key: string; result: Promise<MoveExplanation> } | null = null;
  private hintBoard = "";
  private hintCache = new Map<number, Promise<HumanHint | null>>();

  constructor() {
    if (typeof Worker !== "undefined") {
      try {
        this.worker = new Worker(new URL("./logicWorker.ts", import.meta.url), {
          type: "module",
        });
        this.worker.addEventListener("message", (e: MessageEvent<LogicWorkerResponse>) => {
          this.onResponse(e.data);
        });
        this.worker.addEventListener("error", () => {
          this.worker = null;
          this.flushSync();
        });
      } catch {
        this.worker = null;
      }
    }
  }

  private request<T extends LogicWorkerRequest>(
    req: T,
  ): Promise<Extract<LogicWorkerResponse, { kind: T["kind"] }>>;
  private request(req: LogicWorkerRequest): Promise<LogicWorkerResponse> {
    if (!this.worker) return Promise.resolve(dispatchLogicRequest(req));
    return new Promise((resolve) => {
      const queue = req.kind === "classify" ? this.classifyQueue : this.priorityQueue;
      queue.push({ req, resolve });
      this.pump();
    });
  }

  classifyMove(
    flatRegions: number[],
    prevState: number[][],
    r: number,
    c: number,
    mark: 1 | 2,
  ): Promise<number> {
    return this.request({
      id: this.nextId++,
      kind: "classify",
      flatRegions,
      prevFlat: prevState.flat(),
      r,
      c,
      mark,
    }).then(res => res.level);
  }

  explainMove(
    regionGrid: number[][],
    flatRegions: number[],
    solutionCols: number[],
    move: LastPlayerMove,
  ): Promise<MoveExplanation> {
    const { r, c, mark, prevState } = move;
    const key = JSON.stringify([regionGrid, flatRegions, solutionCols, r, c, mark, prevState]);
    if (this.explanationCache?.key === key) return this.explanationCache.result;

    const result = this.request({
      id: this.nextId++,
      kind: "explain",
      regionGrid,
      flatRegions,
      solutionCols,
      move: { r, c, mark, prevState: prevState.map(row => row.slice()) },
    }).then(res => res.explanation);
    this.explanationCache = { key, result };
    void result.catch(() => {
      if (this.explanationCache?.result === result) this.explanationCache = null;
    });
    return result;
  }

  clearHelpCache(): void {
    this.explanationCache = null;
    this.hintBoard = "";
    this.hintCache.clear();
  }

  findHint(
    regionGrid: number[][],
    flatRegions: number[],
    playerStateGrid: number[][],
    solutionCols: number[],
    maxLevel = 5,
  ): Promise<HumanHint | null> {
    const board = JSON.stringify([regionGrid, flatRegions, solutionCols, playerStateGrid]);
    if (board !== this.hintBoard) {
      this.hintCache.clear();
      this.hintBoard = board;
    }
    const cached = this.hintCache.get(maxLevel);
    if (cached) return cached;

    const result = this.request({
      id: this.nextId++,
      kind: "hint",
      regionGrid,
      flatRegions,
      playerStateGrid: playerStateGrid.map(row => row.slice()),
      solutionCols,
      maxLevel,
    }).then(res => res.hint);
    this.hintCache.set(maxLevel, result);
    void result.catch(() => {
      if (this.hintCache.get(maxLevel) === result) this.hintCache.delete(maxLevel);
    });
    return result;
  }

  loadShared(code: string): Promise<VerifiedPuzzle | null> {
    return this.request({ id: this.nextId++, kind: "loadShared", code }).then(res => res.puzzle);
  }

  clearPendingClassifications(): void {
    const dropped = this.classifyQueue.splice(0, this.classifyQueue.length);
    for (const item of dropped) {
      item.resolve({ id: item.req.id, kind: "classify", level: 0 });
    }
  }

  private pump(): void {
    if (!this.worker || this.inFlight) return;
    const next = this.priorityQueue.shift() ?? this.classifyQueue.shift();
    if (!next) return;
    this.inFlight = next;
    this.worker.postMessage(next.req);
  }

  private onResponse(res: LogicWorkerResponse): void {
    const current = this.inFlight;
    if (!current || current.req.id !== res.id) return;
    this.inFlight = null;
    current.resolve(res.kind === current.req.kind ? res : dispatchLogicRequest(current.req));
    this.pump();
  }

  private flushSync(): void {
    const tasks: QueuedTask[] = [];
    if (this.inFlight) {
      tasks.push(this.inFlight);
      this.inFlight = null;
    }
    tasks.push(...this.priorityQueue.splice(0), ...this.classifyQueue.splice(0));
    for (const task of tasks) {
      task.resolve(dispatchLogicRequest(task.req));
    }
  }
}
