import {
  defaultAdvance,
  getPack,
  getSet,
  isDrawableCodePoint,
  isSpaceCodePoint,
  setsForPack,
  type CharSet,
  type ScriptPack,
} from "../data/sets";
import type { CoverageStats, FormSlot, GlyphSlot, GlyphStatus, Project } from "../types";
import { cmapForm, glyphKey, isArabicScript, isMc, isMn, joinTypeOf, markClassOf, requiredForms } from "./unicode";

type StatusMap = Record<string, { status: Exclude<GlyphStatus, "missing"> }>;

export interface SlotTable {
  slots: GlyphSlot[];
  byKey: Map<string, GlyphSlot>;
  byCodePoint: Map<number, GlyphSlot[]>;
}

export function isSlotDrawable(cp: number): boolean {
  return isDrawableCodePoint(cp) && !isSpaceCodePoint(cp);
}

function slotFormsFor(cp: number): FormSlot[] {
  if (isArabicScript(cp) && joinTypeOf(cp) !== "none") return requiredForms(cp);
  return ["base"];
}

/**
 * Build the complete, deduplicated slot table from enabled packs plus composer
 * additions. Shared characters (e.g. Greek in Greek + Math, punctuation across
 * packs) produce a single Cmap-mapped slot and are simply linked to every set.
 */
export function slotsForProject(project: Project, extraPacks: string[] = []): SlotTable {
  const map = new Map<string, GlyphSlot>();
  const packIds = [...new Set([...project.packs, ...extraPacks])];

  const add = (cp: number, form: FormSlot, set: CharSet, packId: string, labelOverride?: string): void => {
    const key = glyphKey(cp, form);
    const mark = isMc(cp) ? "none" : isMn(cp) ? markClassOf(cp) : "none";
    const spacingMark = isMc(cp);
    const join = joinTypeOf(cp);
    const existing = map.get(key);
    if (existing) {
      if (!existing.setIds.includes(set.id)) existing.setIds.push(set.id);
      if (!existing.packIds.includes(packId)) existing.packIds.push(packId);
      return;
    }
    map.set(key, {
      key,
      codePoint: cp,
      form,
      setIds: [set.id],
      packIds: [packId],
      setLabel: labelOverride ?? set.label,
      mark,
      spacingMark,
      join,
      inCmap: form === cmapForm(cp),
    });
  };

  for (const packId of packIds) {
    const pack = getPack(packId);
    if (!pack) continue;
    for (const setId of pack.setIds) {
      const set = getSet(setId) ?? SET_BY_ID_FALLBACK(setId);
      if (!set) continue;
      for (const cp of set.cps) {
        if (!isSlotDrawable(cp)) continue;
        for (const form of slotFormsFor(cp)) add(cp, form, set, packId);
      }
    }
  }

  // Composer additions. They are always hand-drawn slots, even when the codepoint
  // already belongs to a configured pack (in that case the slot is merged).
  if (project.customChars.length) {
    const customSet: CharSet = {
      id: "custom",
      label: "Custom",
      labelFa: "سفارشی",
      packIds: ["custom"],
      cps: [...project.customChars],
      formMode: "base",
      description: "Characters added individually through the Unicode composer.",
    };
    for (const cp of project.customChars) {
      if (!isSlotDrawable(cp)) continue;
      for (const form of slotFormsFor(cp)) add(cp, form, customSet, "custom");
    }
  }

  const order: Record<FormSlot, number> = { isol: 0, base: 1, init: 2, medi: 3, fina: 4 };
  const slots = [...map.values()].sort((a, b) => a.codePoint - b.codePoint || order[a.form] - order[b.form]);
  const byKey = new Map<string, GlyphSlot>();
  const byCodePoint = new Map<number, GlyphSlot[]>();
  for (const slot of slots) {
    byKey.set(slot.key, slot);
    const arr = byCodePoint.get(slot.codePoint) ?? [];
    arr.push(slot);
    byCodePoint.set(slot.codePoint, arr);
  }
  return { slots, byKey, byCodePoint };
}

/** Kept separate only so no-cycles static analysis stays obvious. */
function SET_BY_ID_FALLBACK(setId: string): CharSet | undefined {
  return getSet(setId);
}

export function slotsForPack(project: Project, packId: string): GlyphSlot[] {
  return slotsForProject(project).slots.filter((s) => s.packIds.includes(packId));
}

export function slotsForSet(project: Project, setId: string): GlyphSlot[] {
  return slotsForProject(project).slots.filter((s) => s.setIds.includes(setId));
}

export function setListForPack(packId: string): CharSet[] {
  return setsForPack(packId);
}

export function slotStatus(slot: GlyphSlot, glyphs: StatusMap): GlyphStatus {
  return glyphs[slot.key]?.status ?? "missing";
}

/** Base-character status: the least advanced required form determines the character's state. */
export function baseStatus(slots: GlyphSlot[], glyphs: StatusMap): GlyphStatus {
  if (!slots.length) return "missing";
  const rank: Record<GlyphStatus, number> = { missing: 0, drawn: 1, review: 2, complete: 3 };
  let worst: GlyphStatus = "complete";
  for (const slot of slots) {
    const st = slotStatus(slot, glyphs);
    if (rank[st] < rank[worst]) worst = st;
  }
  return worst;
}

export function computeCoverage(slots: GlyphSlot[], glyphs: StatusMap): CoverageStats {
  const stats: CoverageStats = {
    total: slots.length,
    missing: 0,
    drawn: 0,
    review: 0,
    complete: 0,
    captured: 0,
    percentCaptured: 0,
    percentComplete: 0,
  };
  for (const slot of slots) {
    const st = slotStatus(slot, glyphs);
    if (st === "missing") {
      stats.missing += 1;
      continue;
    }
    stats.captured += 1;
    if (st === "drawn") stats.drawn += 1;
    else if (st === "review") stats.review += 1;
    else stats.complete += 1;
  }
  stats.percentCaptured = stats.total ? Math.round((stats.captured / stats.total) * 1000) / 10 : 0;
  stats.percentComplete = stats.total ? Math.round((stats.complete / stats.total) * 1000) / 10 : 0;
  return stats;
}

export interface SetStats {
  setId: string;
  label: string;
  labelFa: string;
  packIds: string[];
  totalChars: number;
  capturedChars: number;
  completeChars: number;
  stats: CoverageStats;
}

export function perSetCoverage(project: Project, glyphs: StatusMap): SetStats[] {
  const table = slotsForProject(project);
  const out: SetStats[] = [];
  const seen = new Set<string>();

  const pushSet = (set: CharSet, packIds: string[], slots: GlyphSlot[]): void => {
    if (seen.has(set.id)) return;
    seen.add(set.id);
    const chars = new Set(slots.map((s) => s.codePoint));
    let capturedChars = 0;
    let completeChars = 0;
    for (const cp of chars) {
      const status = baseStatus(table.byCodePoint.get(cp) ?? [], glyphs);
      if (status !== "missing") capturedChars += 1;
      if (status === "complete") completeChars += 1;
    }
    out.push({
      setId: set.id,
      label: set.label,
      labelFa: set.labelFa,
      packIds,
      totalChars: chars.size,
      capturedChars,
      completeChars,
      stats: computeCoverage(slots, glyphs),
    });
  };

  for (const packId of project.packs) {
    const pack = getPack(packId);
    if (!pack) continue;
    for (const setId of pack.setIds) {
      const set = getSet(setId);
      if (!set) continue;
      const slots = table.slots.filter((s) => s.setIds.includes(setId));
      pushSet(set, set.packIds, slots);
    }
  }

  if (project.customChars.length) {
    const slots = table.slots.filter((s) => s.setIds.includes("custom"));
    if (slots.length) {
      pushSet(
        {
          id: "custom",
          label: "Custom additions",
          labelFa: "افزوده‌های سفارشی",
          packIds: ["custom"],
          cps: [...project.customChars],
          formMode: "base",
          description: "Characters added individually through the Unicode composer.",
        },
        ["custom"],
        slots,
      );
    }
  }
  return out;
}

export function perPackCoverage(project: Project, glyphs: StatusMap): Array<{ pack: ScriptPack; stats: CoverageStats }> {
  const table = slotsForProject(project);
  const out: Array<{ pack: ScriptPack; stats: CoverageStats }> = [];
  const ids = [...project.packs];
  if (project.customChars.length) ids.push("custom");
  for (const id of ids) {
    const pack = getPack(id);
    if (!pack) continue;
    const slots = table.slots.filter((s) => s.packIds.includes(id));
    out.push({ pack, stats: computeCoverage(slots, glyphs) });
  }
  return out;
}

/** Next glyph to draw, preferring missing forms in the guided order. */
export function nextSlot(slots: GlyphSlot[], glyphs: StatusMap): GlyphSlot | null {
  return slots.find((s) => !glyphs[s.key]) ?? slots.find((s) => glyphs[s.key]?.status !== "complete") ?? null;
}

export function firstIncompleteSlot(slots: GlyphSlot[], glyphs: StatusMap): GlyphSlot | null {
  return slots.find((s) => !glyphs[s.key]) ?? null;
}

export function defaultAdvanceForSlot(slot: GlyphSlot, project: Project): number {
  return defaultAdvance(slot.codePoint, slot.form, slot.packIds.length ? slot.packIds : project.packs);
}

export function findSlotByKey(project: Project, key: string): GlyphSlot | undefined {
  return slotsForProject(project).byKey.get(key);
}

export function formLabel(form: FormSlot, locale: "en" | "fa" = "en"): string {
  if (locale === "fa") {
    return form === "isol" ? "تنها" : form === "init" ? "آغازی" : form === "medi" ? "میانی" : form === "fina" ? "پایانی" : "پایه";
  }
  return form === "isol" ? "Isolated" : form === "init" ? "Initial" : form === "medi" ? "Medial" : form === "fina" ? "Final" : "Base";
}

export function formProgress(slot: GlyphSlot, glyphs: StatusMap): Array<{ form: FormSlot; label: string; done: boolean }> {
  const forms = slotFormsFor(slot.codePoint);
  return forms.map((form) => ({
    form,
    label: formLabel(form),
    done: form === slot.form ? Boolean(glyphs[slot.key]) : Boolean(glyphs[glyphKey(slot.codePoint, form)]),
  }));
}
