// Modified: prepare boards for the game's fixed top difficulty.
import { generateVerifiedPuzzle, TOP_DIFFICULTY } from './generator.ts';

self.addEventListener('message', () => {
  self.postMessage(generateVerifiedPuzzle(TOP_DIFFICULTY, 64));
});
