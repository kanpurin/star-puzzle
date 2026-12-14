import './styles.css';
import { solveExact, type ExactResult } from './exactSolver.ts';
import { parseBoard } from './parseBoard.ts';
import { decodeBoardCode } from './shareCode.ts';

const form = document.querySelector<HTMLFormElement>('#solverForm')!;
const input = document.querySelector<HTMLTextAreaElement>('#regions')!;
const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
const example = document.querySelector<HTMLButtonElement>('#example')!;
const cancel = document.querySelector<HTMLButtonElement>('#cancel')!;
const status = document.querySelector<HTMLParagraphElement>('#solverStatus')!;
const results = document.querySelector<HTMLElement>('#solverResults')!;
let worker: Worker | null = null;

function setBusy(busy: boolean) {
  submit.disabled = example.disabled = input.readOnly = busy;
  cancel.hidden = !busy;
}

function drawBoard(board: ReturnType<typeof parseBoard>, solution: number[], title: string): HTMLElement {
  const table = document.createElement('table');
  table.className = 'solver-board';
  table.createCaption().textContent = title;
  const body = table.createTBody();
  board.regions.forEach((row, r) => {
    const line = body.insertRow();
    row.forEach((id, c) => {
      const cell = line.insertCell();
      const hasStar = solution[r] === c;
      cell.style.backgroundColor = `hsl(${(id * 137.5) % 360} 72% 84%)`;
      cell.classList.toggle('has-star', hasStar);
      cell.textContent = hasStar ? '★' : board.labels[id];
      cell.setAttribute('aria-label', `${r + 1}行${c + 1}列、色${board.labels[id]}${hasStar ? '、星' : ''}`);
    });
  });
  return table;
}

function display(board: ReturnType<typeof parseBoard>, result: ExactResult) {
  if (result.kind === 'none') {
    status.textContent = '解なし。ルールを満たす星の配置はありません。';
  } else if (result.kind === 'unique') {
    status.textContent = '唯一解。この配置だけがルールを満たします。';
    results.append(drawBoard(board, result.solution, '唯一解'));
  } else {
    status.textContent = '複数解。ルールを満たす配置が少なくとも2つあります。';
    result.solutions.forEach((solution, i) => results.append(drawBoard(board, solution, `解 ${i + 1}`)));
  }
}

function stop() {
  worker?.terminate();
  worker = null;
  setBusy(false);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  stop();
  results.replaceChildren();
  let board: ReturnType<typeof parseBoard>;
  try {
    board = parseBoard(input.value);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : '入力を確認してください。';
    return;
  }

  status.textContent = '星の配置を探索中…';
  setBusy(true);
  try {
    worker = new Worker(new URL('./exactWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    // The same solver is available on browsers that block worker creation.
    try { display(board, solveExact(board.regions)); }
    catch { status.textContent = '探索を実行できませんでした。'; }
    finally { stop(); }
    return;
  }

  const run = worker;
  run.onmessage = ({ data }: MessageEvent<ExactResult>) => {
    if (worker !== run) return;
    display(board, data);
    stop();
  };
  run.onerror = () => {
    if (worker !== run) return;
    status.textContent = '探索を実行できませんでした。';
    stop();
  };
  run.postMessage(board.regions);
});

input.addEventListener('input', () => {
  status.textContent = '';
  results.replaceChildren();
});
example.addEventListener('click', () => {
  // A unique board that remains unsolved by both the earlier Lv5 and pair solvers.
  const regions = decodeBoardCode('AAAAAAAADQ6DrOm-Gq666xbQjR1o8bIAFIrav6-HF40V')!;
  input.value = Array.from({ length: 9 }, (_, r) => regions.slice(r * 9, (r + 1) * 9).map(id => id + 1).join('')).join('\n');
  input.dispatchEvent(new Event('input'));
  input.focus();
});
cancel.addEventListener('click', () => {
  stop();
  status.textContent = '探索を中止しました。';
  submit.focus();
});
