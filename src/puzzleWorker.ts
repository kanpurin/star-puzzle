// Modified: prepare boards for the game's fixed top difficulty.
import { generateVerifiedPuzzle, TOP_DIFFICULTY } from './generator.ts';
import { puzzleLayoutKey } from './shareCode.ts';

self.addEventListener('message', ({ data }: MessageEvent<string[]>) => {
  const shown = new Set(data);
  self.postMessage(generateVerifiedPuzzle(TOP_DIFFICULTY, 64, flat => shown.has(puzzleLayoutKey(flat))));
});
