// Player-facing hint formatting built on the Lean-verified deduction engine (see generator.ts).
// All localized templates live in i18n.ts.

import { getActiveColorTheme, type HumanHint, type MoveExplanation } from "./generator.ts";
import {
  formatCoordForLang,
  formatColLabel,
  formatRowLabel,
  PAIR_HINT_STRINGS,
  UI_STRINGS,
  type Lang,
  type RelationKind,
} from "./i18n.ts";
import type { Pekopuzzle_ApiAction, Pekopuzzle_ApiGroup } from "./_lean/Pekopuzzle/Api.ts";
import type { BugPlusOne } from "./bugPlusOne.ts";

export interface HintView {
  /** Short technique name shown in the pill, e.g. "Locked Line" */
  tag: string;
  /** Deduction level (1-5), or null for a non-deduction nudge */
  level: number | null;
  message: string;
  applyLabel: string;
  legend: string;
  evidence?: string[];
}

export function describeBugPlusOne(bug: BugPlusOne, size: number, lang: Lang): HintView {
  const coord = ([r, c]: [number, number]) => formatCoordForLang(r, c, size, lang);
  const target = coord(bug.target);
  const ja = lang === "ja";
  let message: string;
  if (bug.kind === "cycle") {
    message = ja
      ? `BUG＋1。 ${target} を×と仮定すると、2候補の連鎖を交互にたどって出発点へ戻ったとき、★と×が逆になり矛盾します。したがってここは★です。`
      : `BUG+1: excluding ${target} creates an odd cycle of paired candidates. The starting cell would have to be both a star and a cross, so place a star at ${target}.`;
  } else if (bug.kind === "conflicts") {
    message = ja
      ? `BUG＋1。 ${target} を×と仮定すると、候補2マスの連鎖ができます。連鎖の起点を★にしても×にしても、接する2マスに★が置かれてしまいます。したがってここは★です。`
      : `BUG+1: excluding ${target} creates a chain of paired candidates. Both choices for its starting cell force touching stars, so place a star at ${target}.`;
  } else {
    message = ja
      ? `BUG＋1。 ${target} を×と仮定すると、強調した候補群に2通りの入れ替えが成立します。唯一解に反するので、ここは★です。`
      : `BUG+1: excluding ${target} leaves an interchangeable pair of patterns, contradicting uniqueness.`;
  }
  const evidence = bug.alternatives.map((path, i) => {
    const coordinates = path.map(coord).join(bug.kind === "exchange" ? " ＋ " : " → ");
    if (bug.kind !== "conflicts") return coordinates;
    const initial = i < 2 ? "×" : "★";
    return ja ? `起点${initial}の場合・連鎖${i % 2 + 1}　${coordinates}`
      : `Start ${initial}, chain ${i % 2 + 1}: ${coordinates}`;
  });
  return { tag: "BUG+1", level: 6, legend: UI_STRINGS[lang].hints.legendPlace,
    message, evidence, applyLabel: PAIR_HINT_STRINGS[lang].place };
}

function localizedRegionName(idx: number, lang: Lang): string | undefined {
  return UI_STRINGS[lang].regionNames[getActiveColorTheme()][idx];
}

function groupLabel(g: Pekopuzzle_ApiGroup, n: number, lang: Lang): string {
  const kind = Number(g.kind);
  const idx = Number(g.idx);
  if (kind === 0) return formatRowLabel(idx, lang);
  if (kind === 1) return formatColLabel(idx, n, lang);
  if (kind === 3) {
    const idx2 = Number(g.idx2 ?? 0);
    const tl = formatCoordForLang(idx, idx2, n, lang);
    const br = formatCoordForLang(Math.min(n - 1, idx + 1), Math.min(n - 1, idx2 + 1), n, lang);
    return UI_STRINGS[lang].hints.box2Group(tl, br);
  }
  return UI_STRINGS[lang].hints.regionGroup(localizedRegionName(idx, lang), idx);
}

function relationKind(fr: number, fc: number, r: number, c: number): RelationKind {
  if (Math.abs(fr - r) <= 1 && Math.abs(fc - c) <= 1) {
    return fr !== r && fc !== c ? "diag" : "ortho";
  }
  if (fr === r) return "row";
  if (fc === c) return "col";
  return "region";
}

export interface MoveExplanationView {
  tag: string;
  level: number | null;
  legend: string;
  message: string;
  steps: { level: number; message: string }[];
  canRemoveMistake: boolean;
  removeLabel: string;
}

export function describeMoveExplanation(
  exp: MoveExplanation,
  regionGrid: number[][],
  lang: Lang = "en",
): MoveExplanationView {
  const n = regionGrid.length;
  const coord = formatCoordForLang(exp.move.r, exp.move.c, n, lang);
  const ex = UI_STRINGS[lang].explain;
  const markName = exp.move.mark === 1 ? ex.markPlace : ex.markExclude;

  if (exp.kind === "mistakeX") {
    return {
      level: null,
      legend: "",
      steps: [],
      canRemoveMistake: true,
      ...ex.mistake(coord),
    };
  }

  if (exp.kind === "undetermined" || exp.steps.length === 0) {
    return {
      level: null,
      legend: "",
      steps: [],
      canRemoveMistake: false,
      removeLabel: "",
      ...ex.undetermined(coord, markName),
    };
  }

  if (exp.kind === "direct" && exp.steps.length === 1) {
    const step = exp.steps[0];
    const stepView = describeAction(step.action, regionGrid, coord, lang, 1);
    const isPlace = Number(step.action.rule) === 0;
    return {
      tag: ex.directTag(stepView.tag),
      level: stepView.level,
      legend: isPlace ? ex.legendPlace : ex.legendExclude,
      message: ex.directMessage(coord, markName, stepView.message),
      steps: [],
      canRemoveMistake: false,
      removeLabel: "",
    };
  }

  const renderedSteps = exp.steps.map((s) => {
    const stepView = describeAction(s.action, regionGrid, undefined, lang, 1);
    return { level: stepView.level ?? 1, message: stepView.message };
  });
  return {
    tag: ex.chainTag,
    level: exp.level,
    legend: ex.legendChain,
    message: ex.chainMessage(coord, markName, renderedSteps.length),
    steps: renderedSteps,
    canRemoveMistake: false,
    removeLabel: "",
  };
}

export function describeHint(hint: HumanHint, regionGrid: number[][], lang: Lang = "en"): HintView {
  const [r, c] = hint.targets[0];
  const count = hint.targets.length;
  const coord = formatCoordForLang(r, c, regionGrid.length, lang);
  const h = UI_STRINGS[lang].hints;
  const here = count > 1 ? h.highlightedCells(count) : h.highlightedCell(coord);

  if (hint.kind === "mistakeX") {
    return { level: null, legend: "", ...h.mistake(here) };
  }
  const extra = PAIR_HINT_STRINGS[lang];
  if (hint.kind === "mistakeStar") {
    return { level: null, legend: "", tag: "", message: extra.mistakeStar, applyLabel: extra.remove };
  }
  if (hint.kind === "exactPlacement") {
    return { level: null, legend: "", tag: "", message: extra.exact(coord), applyLabel: extra.place };
  }
  if (hint.kind === "bugPlusOne") return describeBugPlusOne(hint.deduction, regionGrid.length, lang);
  if (hint.kind === "regionPair") {
    const [a, b] = hint.deduction.regions.map(idx => h.regionGroup(localizedRegionName(idx, lang), idx));
    const evidence = hint.deduction.pairs.map(pair =>
      pair.map(([row, column]) => formatCoordForLang(row, column, regionGrid.length, lang)).join(" ＋ "));
    return {
      level: null, legend: h.legendExclude, tag: extra.title, evidence,
      message: extra.message(a, b, hint.deduction.pairs.length), applyLabel: extra.apply,
    };
  }

  return describeAction(hint.action, regionGrid, here, lang, count);
}

/** Friendly wording for one deduction step (single or batched targets). */
export function describeAction(
  act: Pekopuzzle_ApiAction,
  regionGrid: number[][],
  here?: string,
  lang: Lang = "en",
  targetCount = 1,
): HintView {
  const n = regionGrid.length;
  const r = Number(act.targetRow);
  const c = Number(act.targetCol);
  const targetLabel = here ?? formatCoordForLang(r, c, n, lang);
  const groupName = (g: Pekopuzzle_ApiGroup) => groupLabel(g, n, lang);
  const rule = Number(act.rule);
  const level = Number(act.level);
  const g1 = act.groups1[0];
  const g2 = act.groups2[0];
  const h = UI_STRINGS[lang].hints;

  if (rule === 0) {
    return {
      level,
      legend: h.legendPlace,
      ...h.forced(g1 ? groupName(g1) : undefined, targetLabel),
    };
  }

  if (rule === 1) {
    const fr = Number(act.fromRow);
    const fc = Number(act.fromCol);
    const fromCoord = formatCoordForLang(fr, fc, n, lang);
    const rel = h.relation(relationKind(fr, fc, r, c), localizedRegionName(regionGrid[r][c], lang));
    return {
      level,
      legend: h.legendExclude,
      ...h.conflict(fromCoord, rel, targetLabel, targetCount),
    };
  }

  if (rule === 2) {
    return {
      level,
      legend: h.legendExclude,
      ...h.lockedLine(
        g1 ? groupName(g1) : undefined,
        g2 ? groupName(g2) : undefined,
        targetLabel,
        targetCount,
      ),
    };
  }

  if (rule === 3) {
    return {
      level,
      legend: h.legendExclude,
      ...h.touching(g1 ? groupName(g1) : undefined, targetLabel, targetCount),
    };
  }

  if (rule === 6) {
    return {
      level,
      legend: h.legendExclude,
      ...h.commonConflict(g1 ? groupName(g1) : undefined, targetLabel, targetCount),
    };
  }

  const s1 = h.joinList(act.groups1.map(groupName));
  const s2 = h.joinList(act.groups2.map(groupName));
  if (rule === 4) {
    return {
      level,
      legend: h.legendExclude,
      ...h.hallGroup(s1, s2, act.groups1.length, targetLabel, targetCount),
    };
  }

  return {
    level,
    legend: h.legendExclude,
    ...h.mixedHall(s1, s2, act.groups1.length, targetLabel, targetCount),
  };
}
