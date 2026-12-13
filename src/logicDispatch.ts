import { Pekopuzzle } from "./_lean/Pekopuzzle/Api.ts";
import {
  SIZE,
  explainPlayerMove,
  findHumanHint,
  loadSharedPuzzle,
  type HumanHint,
  type LastPlayerMove,
  type MoveExplanation,
  type VerifiedPuzzle,
} from "./generator.ts";

export type LogicWorkerRequest =
  | {
      id: number;
      kind: "classify";
      flatRegions: number[];
      prevFlat: number[];
      r: number;
      c: number;
      mark: 1 | 2;
    }
  | {
      id: number;
      kind: "explain";
      regionGrid: number[][];
      flatRegions: number[];
      solutionCols: number[];
      move: LastPlayerMove;
    }
  | {
      id: number;
      kind: "hint";
      regionGrid: number[][];
      flatRegions: number[];
      playerStateGrid: number[][];
      solutionCols: number[];
      maxLevel: number;
    }
  | {
      id: number;
      kind: "loadShared";
      code: string;
    };

export type LogicWorkerResponse =
  | { id: number; kind: "classify"; level: number }
  | { id: number; kind: "explain"; explanation: MoveExplanation }
  | { id: number; kind: "hint"; hint: HumanHint | null }
  | { id: number; kind: "loadShared"; puzzle: VerifiedPuzzle | null };

export function dispatchLogicRequest(req: LogicWorkerRequest): LogicWorkerResponse {
  switch (req.kind) {
    case "classify": {
      const level = Number(
        Pekopuzzle.classifyMoveFlat(SIZE, req.flatRegions, req.prevFlat, req.r, req.c, req.mark),
      );
      return { id: req.id, kind: req.kind, level };
    }
    case "explain": {
      const explanation = explainPlayerMove(req.regionGrid, req.flatRegions, req.solutionCols, req.move);
      return { id: req.id, kind: req.kind, explanation };
    }
    case "hint": {
      const hint = findHumanHint(
        req.regionGrid,
        req.flatRegions,
        req.playerStateGrid,
        req.solutionCols,
        req.maxLevel,
      );
      return { id: req.id, kind: req.kind, hint };
    }
    case "loadShared": {
      const puzzle = loadSharedPuzzle(req.code);
      return { id: req.id, kind: req.kind, puzzle };
    }
  }
}
