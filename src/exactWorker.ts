import { solveExact } from './exactSolver.ts';

self.addEventListener('message', ({ data }: MessageEvent<number[][]>) => {
  self.postMessage(solveExact(data));
});
