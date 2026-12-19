// Modified: prepare boards for the game's fixed top difficulty.
import { generateVerifiedPuzzle, solutionFamilyForLayout, TOP_DIFFICULTY } from './generator.ts';
import {
  distanceFromRecentBorders, MIN_BOUNDARY_CHANGES, puzzleBorders, puzzleLayoutKey, RECENT_LAYOUT_COUNT,
} from './shareCode.ts';

self.addEventListener('message', ({ data }: MessageEvent<string[]>) => {
  const shown = new Set(data);
  const recentLayouts = data.slice(-RECENT_LAYOUT_COUNT);
  const recent = recentLayouts.map(puzzleBorders);
  const families = new Set(recentLayouts.map(solutionFamilyForLayout).filter(family => family !== null));
  self.postMessage(generateVerifiedPuzzle(TOP_DIFFICULTY, 128, flat => {
    const key = puzzleLayoutKey(flat);
    if (shown.has(key) || distanceFromRecentBorders(key, recent) < MIN_BOUNDARY_CHANGES) return true;
    const family = solutionFamilyForLayout(key);
    return family === null || families.has(family);
  }, families));
});
