export function parseBoard(input: string): { regions: number[][]; labels: string[] } {
  const rows = input.normalize('NFKC').trim().split(/\r?\n/u)
    .map(row => row.trim()).filter(Boolean)
    .map(row => /[\s,、]/u.test(row) ? row.split(/[\s,、]+/u) : Array.from(row));
  const n = rows.length;
  if (!n || rows.some(row => row.length !== n || row.includes(''))) {
    throw new Error('正方形になるように、行数と各行のマス数をそろえてください。');
  }
  const labels = [...new Set(rows.flat())];
  if (labels.length !== n) {
    throw new Error(`${n}×${n}の盤面には${n}種類の色エリアが必要です。入力には${labels.length}種類あります。`);
  }
  const ids = new Map(labels.map((label, id) => [label, id]));
  return { regions: rows.map(row => row.map(label => ids.get(label)!)), labels };
}
