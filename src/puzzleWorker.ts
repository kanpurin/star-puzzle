// Modified: prepare boards for the game's fixed top difficulty.
import { generateVerifiedPuzzle, TOP_DIFFICULTY } from './generator.ts';
import {
  distanceFromRecentBorders, MIN_BOUNDARY_CHANGES, puzzleBorders, puzzleLayoutKey, RECENT_LAYOUT_COUNT,
} from './shareCode.ts';

self.addEventListener('message', ({ data }: MessageEvent<string[]>) => {
  const shown = new Set(data);
  const recent = data.slice(-RECENT_LAYOUT_COUNT).map(puzzleBorders);
  self.postMessage(generateVerifiedPuzzle(TOP_DIFFICULTY, 128, flat => {
    const key = puzzleLayoutKey(flat);
    return shown.has(key) || distanceFromRecentBorders(key, recent) < MIN_BOUNDARY_CHANGES;
  }));
});
