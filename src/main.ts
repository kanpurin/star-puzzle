// Modified from conao3/lean-pekopuzzle: simplified, neutral star interface.
import './styles.css';
import { PuzzlePool } from './puzzlePool.ts';
import { LogicWorkerClient } from './logicClient.ts';
import { ENHANCED_HINT_LEVEL, EXCLUDED, PLACED, UNKNOWN, getRegionMeta, loadBugPuzzle, type VerifiedPuzzle, type HumanHint } from './generator.ts';
import { describeHint, describeAction, describeBugPlusOne } from './hints.ts';
import { STAR_UI as U } from './i18n.ts';
import { Pekopuzzle } from './_lean/Pekopuzzle/Api.ts';
import { findLineExclusions } from './lineExclusions.ts';

const root = document.querySelector<HTMLDivElement>('#app')!;
root.innerHTML = `<header><span class="brand">✦</span><h1>${U.title}</h1><span id="difficulty" class="badge">${U.hard}</span></header>
<p class="intro">${U.intro}</p><div class="toolbar"><span id="remaining"></span><button id="undo">${U.undo}</button><button id="reset">${U.reset}</button></div>
<div id="board" role="group" aria-label="${U.board}"></div><p id="status" role="status"></p>
<div class="actions"><button id="hint">${U.hint}</button><button id="new" class="primary">${U.new}</button></div>
<label class="option"><input type="checkbox" id="auto" checked>${U.auto}</label>
<label class="option"><input type="checkbox" id="autoLine" checked>${U.autoLine}</label>
<label class="option"><input type="checkbox" id="autoStar" checked>${U.autoStar}</label>
<section id="hintPanel" hidden><p id="hintText"></p><details id="hintEvidence" hidden><summary>${U.hintEvidence}</summary><ul id="hintPairs"></ul></details><button id="apply">${U.apply}</button><button id="closeHint">${U.close}</button></section>
<details><summary>${U.rules}</summary><p>${U.rulesText}</p><p>${U.controls}</p></details>
<details id="proof"><summary>${U.proof}</summary><ol id="proofList"></ol></details>
<footer><a href="./solver.html">盤面を入力して解く</a> · Based on <a href="https://github.com/conao3/lean-pekopuzzle">conao3/lean-pekopuzzle</a> · <a href="./LICENSE">Apache-2.0</a></footer>`;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const board = el('board');
const pool = new PuzzlePool();
const logic = new LogicWorkerClient();
let puzzle: VerifiedPuzzle | null = null;
let grid: number[][] = [];
let history: number[][][] = [];
let cells: HTMLButtonElement[][] = [];
let hint: HumanHint | null = null;
let revision = 0;
let loading = false;
let completed = false;
let autoStarTimer: number | undefined;
let autoStarChaining = false;
let tap: {r:number;c:number;time:number;before:number[][];changed:boolean} | null = null;
let drag: {id:number;r:number;c:number;x:number;y:number;moved:boolean;mark:number;seen:Set<string>;interrupted:boolean} | null = null;
const clone = () => grid.map(row => row.slice());
const neutral = (s: string) => s.replaceAll('ぺこら', '星');
function closeHint() {
  revision++;
  hint = null;
  el('hintPanel').hidden = true;
}
function invalidate() {
  closeHint();
  logic.clearHelpCache();
}
function stopAutoStars() {
  window.clearTimeout(autoStarTimer);
  autoStarTimer = undefined;
  autoStarChaining = false;
}
function save() { stopAutoStars(); history.push(clone()); invalidate(); }
function clearTap() { tap = null; }
function hasIncorrectMarks(solution: number[]) {
  return grid.some((row, r) =>
    row[solution[r]] === EXCLUDED || row.some((mark, c) => mark === PLACED && c !== solution[r]));
}
function lineExclusions() {
  if (!puzzle || !el<HTMLInputElement>('autoLine').checked) return [];
  return hasIncorrectMarks(puzzle.solutionCols) ? [] : findLineExclusions(puzzle.regionGrid, grid);
}
function applyLineExclusions(targets = lineExclusions()) {
  for (const [r, c] of targets) grid[r][c] = EXCLUDED;
  return targets.length > 0;
}
function findAutoStar(): [number, number] | null {
  if (!puzzle || !el<HTMLInputElement>('autoStar').checked || hasIncorrectMarks(puzzle.solutionCols)) return null;
  const next = Pekopuzzle.findBasicAutoPlaceFlat(grid.length, puzzle.flatRegions, grid.flat());
  if (!next) return null;
  const r = Number(next.targetRow), c = Number(next.targetCol);
  return grid[r][c] === UNKNOWN && puzzle.solutionCols[r] === c ? [r, c] : null;
}
function markAutoStar([r, c]: [number, number]) {
  grid[r][c] = PLACED;
  excludeAround(r, c);
}
function fillOpeningAssists() {
  // Each successful pass settles at least one previously unknown cell.
  let changed: boolean;
  do {
    changed = applyLineExclusions();
    const star = findAutoStar();
    if (star) {
      markAutoStar(star);
      changed = true;
    }
  } while (changed);
}
function scheduleAutoStar(delay: number, chaining = false) {
  if (!puzzle || loading || completed || !el<HTMLInputElement>('autoStar').checked) return;
  stopAutoStars();
  autoStarChaining = chaining;
  autoStarTimer = window.setTimeout(() => {
    autoStarTimer = undefined;
    autoStarChaining = false;
    const star = findAutoStar();
    if (!star) return;
    clearTap();
    invalidate();
    // Keep the triggering move's undo entry for the entire chain.
    markAutoStar(star);
    applyLineExclusions();
    render();
    scheduleAutoStar(180, true);
  }, delay);
}
function render() {
  if (!puzzle) return;
  let count = 0;
  completed = puzzle.solutionCols.every((c,r) => grid[r][c] === 1) && grid.flat().filter(v=>v===1).length === 9;
  for(let r=0;r<9;r++) for(let c=0;c<9;c++) {
    const cell=cells[r][c], value=grid[r][c];
    if(value===1) count++;
    cell.textContent=value===1?'★':value===2?'×':'';
    cell.classList.toggle('star',value===1);
    cell.classList.toggle('target',!!hint?.targets.some(([a,b])=>a===r&&b===c));
    cell.classList.toggle('premise',!!hint?.premiseCells.some(([a,b])=>a===r&&b===c));
    cell.classList.toggle('scope',!!hint?.scopeCells.some(([a,b])=>a===r&&b===c));
    cell.setAttribute('aria-label', U.cell(r,c,puzzle.regionGrid[r][c],value));
    cell.disabled=loading;
  }
  el('remaining').textContent=U.remaining(count);
  el<HTMLButtonElement>('undo').disabled=!history.length||loading;
  el<HTMLButtonElement>('hint').disabled=loading||completed;
  el<HTMLButtonElement>('reset').disabled=loading;
  el('status').textContent=loading?U.loading:completed?U.complete:U.controls;
}
function excludeAround(r:number,c:number) {
  if(!el<HTMLInputElement>('auto').checked||!puzzle) return;
  for(let a=0;a<9;a++) for(let b=0;b<9;b++)
    if(grid[a][b]===0&&(a===r||b===c||puzzle.regionGrid[a][b]===puzzle.regionGrid[r][c]||(Math.abs(a-r)<=1&&Math.abs(b-c)<=1))) grid[a][b]=2;
}
function place(r:number,c:number, assist = true) {
  if(loading||completed) return;
  save(); grid[r][c]=grid[r][c]===1?0:1;
  if(grid[r][c]===1) excludeAround(r,c);
  applyLineExclusions();
  render();
  if(assist) scheduleAutoStar(340);
}
function cross(r:number,c:number, assist = true) {
  if(loading||completed||grid[r][c]===1) return;
  save(); grid[r][c]=grid[r][c]===2?0:2;
  applyLineExclusions();
  render();
  if(assist) scheduleAutoStar(340);
}
function buildBoard() {
  board.replaceChildren(); cells=[];
  for(let r=0;r<9;r++) {
    cells[r]=[];
    for(let c=0;c<9;c++) {
      const cell=document.createElement('button');
      cell.className='cell'; cell.dataset.r=String(r); cell.dataset.c=String(c);
      const reg=puzzle!.regionGrid[r][c];
      cell.style.background=getRegionMeta(reg)!.color;
      cell.style.borderTopWidth=r===0||puzzle!.regionGrid[r-1][c]!==reg?'2px':'0.5px';
      cell.style.borderLeftWidth=c===0||puzzle!.regionGrid[r][c-1]!==reg?'2px':'0.5px';
      cell.style.borderBottomWidth=r===8?'2px':'0.5px';
      cell.style.borderRightWidth=c===8?'2px':'0.5px';
      cell.addEventListener('contextmenu',e=>{e.preventDefault();clearTap();place(r,c);});
      cell.addEventListener('keydown',e=>{
        let a=r,b=c;
        if(e.key==='ArrowUp')a--; else if(e.key==='ArrowDown')a++; else if(e.key==='ArrowLeft')b--; else if(e.key==='ArrowRight')b++;
        else if(e.key===' '||e.key==='Enter') {e.preventDefault();if(!e.repeat){clearTap();e.key===' '?cross(r,c):place(r,c);}return;} else return;
        e.preventDefault();cells[a]?.[b]?.focus();
      });
      cell.addEventListener('click',e=>{if(e.detail===0){clearTap();cross(r,c);}});
      cell.addEventListener('pointerdown',e=>{
        if(e.button!==0||!e.isPrimary||loading||completed) return;
        const interrupted = autoStarChaining;
        stopAutoStars();
        e.preventDefault();cell.focus();cell.setPointerCapture(e.pointerId);
        drag={id:e.pointerId,r,c,x:e.clientX,y:e.clientY,moved:false,mark:grid[r][c]===2?0:2,seen:new Set(),interrupted};
      });
      board.append(cell);cells[r][c]=cell;
    }
  }
}
board.addEventListener('pointermove',e=>{
  const d=drag;if(!d||d.id!==e.pointerId)return;
  if(!d.moved&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>8) {
    d.moved=true;clearTap();save();
    if(grid[d.r][d.c]!==1)grid[d.r][d.c]=d.mark;
    d.seen.add(`${d.r},${d.c}`);
  }
  if(!d.moved)return;
  const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLButtonElement>('.cell');
  if(cell){const r=Number(cell.dataset.r),c=Number(cell.dataset.c),key=`${r},${c}`;
    if(!d.seen.has(key)){d.seen.add(key);if(grid[r][c]!==1)grid[r][c]=d.mark;}}
  render();
});
board.addEventListener('pointerup',e=>{
  const d=drag;drag=null;if(!d||e.pointerId!==d.id)return;
  if(d.moved){
    applyLineExclusions();
    render();
    if(!d.interrupted)scheduleAutoStar(340);
    return;
  }
  const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.cell');
  if(target!==cells[d.r][d.c]){clearTap();return;}
  const {r,c}=d;
  if(tap&&tap.r===r&&tap.c===c&&e.timeStamp-tap.time<=300) {
    // Roll back the immediate cross and its undo record before placing a star.
    grid=tap.before;if(tap.changed)history.pop();clearTap();place(r,c,!d.interrupted);
  } else {
    clearTap();const before=clone(),changed=grid[r][c]!==1;
    if(changed)cross(r,c,!d.interrupted);tap={r,c,time:e.timeStamp,before,changed};
  }
});
board.addEventListener('pointercancel',()=>{drag=null;clearTap();});
board.addEventListener('lostpointercapture',()=>{drag=null;});
window.addEventListener('blur',()=>{drag=null;clearTap();stopAutoStars();});
async function newPuzzle(bugCode: string | null = null) {
  if(loading)return;
  loading=true;clearTap();stopAutoStars();invalidate();render();el('status').textContent=U.loading;
  el<HTMLButtonElement>('new').disabled=true;
  let failed = false;
  try {
    const next = bugCode ? loadBugPuzzle(bugCode) : await pool.take();
    if (!next) throw new Error('Invalid BUG+1 puzzle');
    puzzle = next;
    el('difficulty').textContent = puzzle.extendedSteps ? 'BUG＋1' : U.hard;
    el<HTMLDetailsElement>('proof').open = false;
    reset();
    fillOpeningAssists();
    buildBoard();
  } catch {
    failed = true;
  } finally {
    loading = false;
    el<HTMLButtonElement>('new').disabled = false;
  }
  render();
  if (failed) el('status').textContent = U.error;
}
function reset() {stopAutoStars();grid=Array.from({length:9},()=>Array(9).fill(0));history=[];completed=false;clearTap();invalidate();}
el('new').onclick=()=>{if(!history.length||completed||confirm(U.confirmNew))newPuzzle();};
el('reset').onclick=()=>{if(confirm(U.confirmReset)){reset();render();}};
el('undo').onclick=()=>{const previous=history.pop();if(previous){stopAutoStars();grid=previous;clearTap();invalidate();render();}};
el('autoStar').onchange=()=>{stopAutoStars();};
el('autoLine').onchange=()=>{
  clearTap();
  if (loading || completed) return;
  const targets = lineExclusions();
  if (targets.length) {
    save();
    applyLineExclusions(targets);
    render();
  }
};
el('hint').onclick=async()=>{
  if(!puzzle||loading||completed)return;
  stopAutoStars();
  if(!el('hintPanel').hidden){closeHint();render();return;}
  clearTap();const token=++revision, current=puzzle;
  el('hintPanel').hidden=false;el('hintText').textContent=U.searching;el('apply').hidden=true;
  const evidence = el<HTMLDetailsElement>('hintEvidence');
  evidence.hidden = true;
  evidence.open = false;
  try {
    const result=await logic.findHint(current.regionGrid,current.flatRegions,grid,current.solutionCols,ENHANCED_HINT_LEVEL);
    if(token!==revision)return;
    hint=result;
    const description=result?describeHint(result,current.regionGrid,'ja'):null;
    el('hintText').textContent=description?neutral(description.message):U.noHint;
    el('apply').textContent=description?.applyLabel||U.apply;
    const choices = (description?.evidence ?? []).map(pair => {
      const item = document.createElement('li');
      item.textContent = pair;
      return item;
    });
    el('hintPairs').replaceChildren(...choices);
    evidence.hidden = choices.length === 0;
    el('apply').hidden=!result;render();
  } catch {if(token===revision)el('hintText').textContent=U.error;}
};
el('apply').onclick=()=>{
  if(!hint||loading||completed)return;
  clearTap();const selected=hint;save();
  for(const [r,c] of selected.targets) {
    if (selected.kind === 'mistakeX' || selected.kind === 'mistakeStar') grid[r][c] = UNKNOWN;
    else if (selected.kind === 'exactPlacement' || selected.kind === 'bugPlusOne' || (selected.kind === 'deduction' && Number(selected.action.rule) === 0)) grid[r][c] = PLACED;
    else grid[r][c] = EXCLUDED;
    if(grid[r][c]===1)excludeAround(r,c);
  }
  applyLineExclusions();
  render();
  scheduleAutoStar(340);
};
el('closeHint').onclick=()=>{closeHint();render();};
el('proof').addEventListener('toggle',()=>{
  const list=el('proofList');list.replaceChildren();
  if(!puzzle||!el<HTMLDetailsElement>('proof').open)return;
  const steps = puzzle.extendedSteps ?? puzzle.trace.map(action => ({ kind: 'lean' as const, action }));
  for (const step of steps) {
    const item = document.createElement('li');
    if (step.kind === 'lean') {
      item.textContent = neutral(describeAction(step.action, puzzle.regionGrid, undefined, 'ja').message);
    } else {
      const view = step.kind === 'bugPlusOne'
        ? describeBugPlusOne(step.deduction, puzzle.regionGrid.length, 'ja')
        : describeHint({ kind: 'regionPair', deduction: step.deduction, targets: step.deduction.targets,
            premiseCells: [], scopeCells: [] }, puzzle.regionGrid, 'ja');
      item.textContent = neutral(view.message);
      if (view.evidence?.length) {
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = U.hintEvidence;
        details.append(summary);
        for (const text of view.evidence) {
          const line = document.createElement('p');
          line.textContent = text;
          details.append(line);
        }
        item.append(details);
      }
    }
    list.append(item);
  }
});
document.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='z'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat)el('undo').click();});
void newPuzzle(new URLSearchParams(location.search).get('bug'));
