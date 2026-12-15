// Compact 44-character Base64url encoding for 9x9 region grids (9^81 < 2^257 < 2^264 = 33 bytes).
// Pure TypeScript without btoa/Buffer so it runs identically in browsers, Workers, and Node.

const GRID_SIZE = 9;
const CELL_COUNT = GRID_SIZE * GRID_SIZE;
const BYTE_LENGTH = 33;
const CODE_LENGTH = 44; // 33 * 4 / 3, exact multiple of 3 bytes (no padding)
const MAX_VALUE = 9n ** BigInt(CELL_COUNT);

const B64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const B64URL_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64URL.length; i++) {
  B64URL_LOOKUP[B64URL.charCodeAt(i)] = i;
}

export function encodeBoardCode(flatRegions: readonly number[]): string {
  if (flatRegions.length !== CELL_COUNT) {
    throw new Error(`Expected ${CELL_COUNT} cells, got ${flatRegions.length}`);
  }
  let acc = 0n;
  for (let i = 0; i < CELL_COUNT; i++) {
    const v = flatRegions[i];
    if (!Number.isInteger(v) || v < 0 || v >= GRID_SIZE) {
      throw new Error(`Invalid region index ${v} at cell ${i}`);
    }
    acc = acc * 9n + BigInt(v);
  }

  const bytes = new Uint8Array(BYTE_LENGTH);
  for (let i = BYTE_LENGTH - 1; i >= 0; i--) {
    bytes[i] = Number(acc & 0xffn);
    acc >>= 8n;
  }

  let out = "";
  for (let i = 0; i < BYTE_LENGTH; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out +=
      B64URL[(n >> 18) & 63] +
      B64URL[(n >> 12) & 63] +
      B64URL[(n >> 6) & 63] +
      B64URL[n & 63];
  }
  return out;
}

// Renumber regions by first appearance so color changes do not create new puzzles.
export function puzzleLayoutKey(flatRegions: readonly number[]): string {
  const canonical = new Map<number, number>();
  return flatRegions.map(region => {
    if (!canonical.has(region)) canonical.set(region, canonical.size);
    return canonical.get(region)!;
  }).join("");
}

export const RECENT_LAYOUT_COUNT = 8;
export const MIN_BOUNDARY_CHANGES = 10;

// The visible borders are invariant under relabeling the regions.
export function puzzleBorders(layout: string): string {
  let borders = "";
  for (let i = 0; i < CELL_COUNT; i++) {
    if (i % GRID_SIZE !== GRID_SIZE - 1) borders += Number(layout[i] !== layout[i + 1]);
    if (i < CELL_COUNT - GRID_SIZE) borders += Number(layout[i] !== layout[i + GRID_SIZE]);
  }
  return borders;
}

export function distanceFromRecentBorders(layout: string, recentBorders: readonly string[]): number {
  const borders = puzzleBorders(layout);
  let closest = borders.length;
  for (const recent of recentBorders) {
    let changes = 0;
    for (let i = 0; i < borders.length; i++) changes += Number(borders[i] !== recent[i]);
    closest = Math.min(closest, changes);
  }
  return closest;
}

export function decodeBoardCode(raw: string): number[] | null {
  const code = raw.trim();
  if (code.length !== CODE_LENGTH) return null;

  const bytes = new Uint8Array(BYTE_LENGTH);
  let bi = 0;
  for (let i = 0; i < CODE_LENGTH; i += 4) {
    const c0 = code.charCodeAt(i);
    const c1 = code.charCodeAt(i + 1);
    const c2 = code.charCodeAt(i + 2);
    const c3 = code.charCodeAt(i + 3);
    if (c0 >= 128 || c1 >= 128 || c2 >= 128 || c3 >= 128) return null;
    const v0 = B64URL_LOOKUP[c0];
    const v1 = B64URL_LOOKUP[c1];
    const v2 = B64URL_LOOKUP[c2];
    const v3 = B64URL_LOOKUP[c3];
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return null;
    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    bytes[bi++] = (n >> 16) & 0xff;
    bytes[bi++] = (n >> 8) & 0xff;
    bytes[bi++] = n & 0xff;
  }

  let acc = 0n;
  for (let i = 0; i < BYTE_LENGTH; i++) {
    acc = (acc << 8n) | BigInt(bytes[i]);
  }
  if (acc >= MAX_VALUE) return null;

  const flat = new Array<number>(CELL_COUNT);
  const seen = new Uint8Array(GRID_SIZE);
  for (let i = CELL_COUNT - 1; i >= 0; i--) {
    const digit = Number(acc % 9n);
    acc /= 9n;
    flat[i] = digit;
    seen[digit] = 1;
  }
  for (let r = 0; r < GRID_SIZE; r++) {
    if (!seen[r]) return null;
  }
  return flat;
}
