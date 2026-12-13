import { generateVerifiedPuzzle, type Difficulty, type VerifiedPuzzle } from "./generator.ts";

interface WorkerRequest {
  id: number;
  difficulty: Difficulty;
}

interface WorkerResponse {
  id: number;
  difficulty: Difficulty;
  puzzle: VerifiedPuzzle;
}

self.addEventListener("message", (e: MessageEvent<WorkerRequest>) => {
  const { id, difficulty } = e.data;
  const puzzle = generateVerifiedPuzzle(difficulty);
  const res: WorkerResponse = { id, difficulty, puzzle };
  self.postMessage(res);
});
