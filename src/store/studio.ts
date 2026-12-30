import { create } from "zustand";
import {
  DEFAULT_METRICS,
  PACK_IDS,
  RECOMMENDED_PACKS,
  isDrawableCodePoint,
  isSpaceCodePoint,
  setsForPack,
} from "../data/sets";
import type {
  FormSlot,
  GlyphData,
  GlyphStatus,
  LayoutOptions,
  Locale,
  Metrics,
  Project,
  ProjectMeta,
  Stroke,
} from "../types";
import { isMn, requiredForms } from "../lib/unicode";
import { bboxOfStrokes, newStrokeId, transformStrokes, translateStrokes } from "../lib/strokes";

export type TabId = "glyphs" | "draw" | "preview" | "validate" | "export" | "about";
export type GlyphFilter = "all" | "missing" | "drawn" | "review" | "complete";

export interface HistoryEntry {
  label: string;
  before: Record<string, GlyphData | undefined>;
  after: Record<string, GlyphData | undefined>;
}

export interface CreateProjectInput {
  meta: ProjectMeta;
  metrics?: Metrics;
  packs: string[];
}

interface StudioData {
  locale: Locale;
  project: Project | null;
  glyphs: Record<string, GlyphData>;
  history: HistoryEntry[];
  redoStack: HistoryEntry[];
  tab: TabId;
  activeSetId: string | null;
  activeKey: string | null;
  charSearch: string;
  glyphFilter: GlyphFilter;
  multiSelect: string[];
  arrangeMode: boolean;
}

interface StudioActions {
  createProject(input: CreateProjectInput): void;
  loadProject(project: Project, glyphs: Record<string, GlyphData>): void;
  closeProject(): void;
  updateMeta(patch: Partial<ProjectMeta>): void;
  setMetrics(metrics: Metrics): void;
  setLocale(locale: Locale): void;
  setTab(tab: TabId): void;
  setActiveSet(setId: string | null): void;
  setActiveKey(key: string | null): void;
  openGlyph(key: string): void;
  setCharSearch(value: string): void;
  setGlyphFilter(value: GlyphFilter): void;
  toggleMulti(key: string): void;
  setMultiSelect(keys: string[]): void;
  clearMultiSelect(): void;
  setArrangeMode(value: boolean): void;
  addStroke(key: string, meta: { codePoint: number; form: FormSlot; advanceWidth: number }, stroke: Stroke): void;
  removeStrokes(key: string, strokeIds: string[]): void;
  deleteGlyph(key: string): void;
  setStrokes(key: string, strokes: Stroke[], label?: string): void;
  moveGlyphs(keys: string[], dx: number, dy: number, label?: string): void;
  transformGlyphs(keys: string[], opts: { sx?: number; sy?: number; rotate?: number }, label?: string): void;
  setStatus(keys: string | string[], status: Exclude<GlyphStatus, "missing">): void;
  setAdvance(key: string, advance: number): void;
  setOption<K extends keyof LayoutOptions>(key: K, value: LayoutOptions[K]): void;
  addCustomChar(cp: number): { ok: boolean; message?: string };
  undo(): void;
  redo(): void;
}

export type StudioState = StudioData & StudioActions;

const DEFAULT_OPTIONS: LayoutOptions = {
  autoLigatures: true,
  autoConjuncts: true,
  autoKerning: true,
  autoMarks: true,
  inkWidth: 46,
  pressure: true,
};

export function defaultMeta(): ProjectMeta {
  return {
    familyName: "My Hand",
    styleName: "Regular",
    version: "1.000",
    designer: "",
    license: "SIL Open Font License 1.1",
    description: "A handwritten typeface drawn in the browser with Qalam Studio.",
  };
}

export const DEFAULT_PROJECT_DRAFT: CreateProjectInput = {
  meta: defaultMeta(),
  metrics: DEFAULT_METRICS,
  packs: RECOMMENDED_PACKS,
};

const initialData: StudioData = {
  locale: "en",
  project: null,
  glyphs: {},
  history: [],
  redoStack: [],
  tab: "glyphs",
  activeSetId: null,
  activeKey: null,
  charSearch: "",
  glyphFilter: "all",
  multiSelect: [],
  arrangeMode: false,
};

function firstSetIdFor(packs: string[]): string | null {
  for (const packId of packs) {
    const sets = setsForPack(packId);
    if (sets.length) return sets[0].id;
  }
  return null;
}

function asArray<T>(value: T | T[]): T[] {
  return Array.isArray(value) ? value : [value];
}

function isZeroAdvanceMark(g: GlyphData): boolean {
  return isMn(g.codePoint) && g.advanceWidth === 0;
}

export const useStudio = create<StudioState>((set, get) => {
  /** Apply glyph replacements as a single undoable history entry. */
  const commit = (label: string, after: Record<string, GlyphData | undefined>): void => {
    const state = get();
    const before: Record<string, GlyphData | undefined> = {};
    let changed = false;
    for (const key of Object.keys(after)) {
      before[key] = state.glyphs[key];
      if (state.glyphs[key] !== after[key]) changed = true;
    }
    if (!changed) return;
    const nextGlyphs = { ...state.glyphs };
    for (const [key, value] of Object.entries(after)) {
      if (value === undefined) delete nextGlyphs[key];
      else nextGlyphs[key] = value;
    }
    const history = [...state.history, { label, before, after }];
    if (history.length > 100) history.shift();
    set({ glyphs: nextGlyphs, history, redoStack: [] });
  };

  const moveAdvance = (g: GlyphData, movedStrokes: Stroke[], dx: number): number => {
    if (g.advanceWidth === 0 || Math.abs(dx) < 1e-9) return g.advanceWidth;
    const oldB = bboxOfStrokes(g.strokes);
    const newB = bboxOfStrokes(movedStrokes);
    if (!oldB || !newB) return g.advanceWidth;
    const oldRSB = Math.max(0, g.advanceWidth - oldB.xMax);
    return Math.max(0, Math.round(newB.xMax + oldRSB));
  };

  return {
    ...initialData,

    createProject(input) {
      const meta = { ...defaultMeta(), ...input.meta };
      meta.familyName = meta.familyName.trim() || "My Hand";
      meta.styleName = meta.styleName.trim() || "Regular";
      meta.version = meta.version.trim() || "1.000";
      const packs = [...new Set(input.packs.filter((p) => PACK_IDS.includes(p) && p !== "custom"))];
      if (!packs.length) packs.push(...RECOMMENDED_PACKS);
      const project: Project = {
        meta,
        metrics: input.metrics ? { ...input.metrics } : { ...DEFAULT_METRICS },
        packs,
        customChars: [],
        options: { ...DEFAULT_OPTIONS },
      };
      set({
        project,
        glyphs: {},
        history: [],
        redoStack: [],
        tab: "glyphs",
        activeSetId: firstSetIdFor(packs),
        activeKey: null,
        charSearch: "",
        glyphFilter: "all",
        multiSelect: [],
        arrangeMode: false,
      });
    },

    loadProject(project, glyphs) {
      set({
        project,
        glyphs,
        history: [],
        redoStack: [],
        tab: "glyphs",
        activeSetId: firstSetIdFor(project.packs) ?? (project.customChars.length ? "custom" : null),
        activeKey: null,
        charSearch: "",
        glyphFilter: "all",
        multiSelect: [],
        arrangeMode: false,
      });
    },

    closeProject() {
      set({ ...initialData, locale: get().locale, glyphs: {} });
    },

    updateMeta(patch) {
      const project = get().project;
      if (!project) return;
      set({ project: { ...project, meta: { ...project.meta, ...patch } } });
    },

    setMetrics(metrics) {
      const project = get().project;
      if (!project) return;
      set({ project: { ...project, metrics: { ...metrics } } });
    },

    setLocale(locale) {
      set({ locale });
    },

    setTab(tab) {
      set({ tab });
    },

    setActiveSet(setId) {
      set({ activeSetId: setId, multiSelect: [], arrangeMode: false });
    },

    setActiveKey(key) {
      set({ activeKey: key });
    },

    openGlyph(key) {
      set({ activeKey: key, tab: "draw", arrangeMode: false });
    },

    setCharSearch(value) {
      set({ charSearch: value });
    },

    setGlyphFilter(value) {
      set({ glyphFilter: value });
    },

    toggleMulti(key) {
      set((state) => ({
        multiSelect: state.multiSelect.includes(key) ? state.multiSelect.filter((k) => k !== key) : [...state.multiSelect, key],
      }));
    },

    setMultiSelect(keys) {
      set({ multiSelect: [...new Set(keys)] });
    },

    clearMultiSelect() {
      set({ multiSelect: [], arrangeMode: false });
    },

    setArrangeMode(value) {
      set({ arrangeMode: value });
    },

    addStroke(key, meta, stroke) {
      const state = get();
      if (!state.project) return;
      const existing = state.glyphs[key];
      const nextStroke: Stroke = { ...stroke, id: stroke.id || newStrokeId() };
      const glyph: GlyphData = existing
        ? { ...existing, strokes: [...existing.strokes, nextStroke], updatedAt: Date.now() }
        : {
            key,
            codePoint: meta.codePoint,
            form: meta.form,
            strokes: [nextStroke],
            advanceWidth: Math.max(0, Math.round(meta.advanceWidth)),
            status: "drawn",
            source: "hand",
            updatedAt: Date.now(),
          };
      commit(existing ? "Add stroke" : "Draw glyph", { [key]: glyph });
    },

    removeStrokes(key, strokeIds) {
      const existing = get().glyphs[key];
      if (!existing) return;
      const drop = new Set(strokeIds);
      const kept = existing.strokes.filter((s) => !drop.has(s.id));
      if (kept.length === existing.strokes.length) return;
      if (!kept.length) commit("Erase strokes (glyph removed)", { [key]: undefined });
      else commit("Erase strokes", { [key]: { ...existing, strokes: kept, updatedAt: Date.now() } });
    },

    deleteGlyph(key) {
      if (!get().glyphs[key]) return;
      commit("Delete glyph", { [key]: undefined });
    },

    setStrokes(key, strokes, label = "Edit contour") {
      const existing = get().glyphs[key];
      if (!existing) return;
      commit(label, { [key]: { ...existing, strokes, updatedAt: Date.now() } });
    },

    moveGlyphs(keys, dx, dy, label = "Move glyph") {
      const state = get();
      if (!state.project) return;
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01)) return;
      const after: Record<string, GlyphData> = {};
      for (const key of new Set(keys)) {
        const g = state.glyphs[key];
        if (!g || !g.strokes.length) continue;
        const moved = translateStrokes(g.strokes, dx, dy);
        const advanceWidth = isZeroAdvanceMark(g) ? 0 : moveAdvance(g, moved, dx);
        after[key] = { ...g, strokes: moved, advanceWidth, updatedAt: Date.now() };
      }
      commit(label, after);
    },

    transformGlyphs(keys, opts, label = "Transform glyph") {
      const state = get();
      if (!state.project) return;
      const after: Record<string, GlyphData> = {};
      const horizontalChange = (opts.sx !== undefined && opts.sx !== 1) || (opts.rotate !== undefined && opts.rotate !== 0);
      for (const key of new Set(keys)) {
        const g = state.glyphs[key];
        if (!g || !g.strokes.length) continue;
        const bbox = bboxOfStrokes(g.strokes);
        if (!bbox) continue;
        const pivotX = (bbox.xMin + bbox.xMax) / 2;
        const pivotY = (bbox.yMin + bbox.yMax) / 2;
        const nextStrokes = transformStrokes(g.strokes, { ...opts, pivotX, pivotY });
        let advanceWidth = g.advanceWidth;
        if (horizontalChange && g.advanceWidth > 0) {
          const nb = bboxOfStrokes(nextStrokes);
          if (nb) {
            const oldRSB = Math.max(0, g.advanceWidth - bbox.xMax);
            advanceWidth = Math.max(0, Math.round(nb.xMax + oldRSB));
          }
        }
        after[key] = { ...g, strokes: nextStrokes, advanceWidth, updatedAt: Date.now() };
      }
      commit(label, after);
    },

    setStatus(keys, status) {
      const after: Record<string, GlyphData> = {};
      for (const key of asArray(keys)) {
        const g = get().glyphs[key];
        if (!g || !g.strokes.length || g.status === status) continue;
        after[key] = { ...g, status, updatedAt: Date.now() };
      }
      commit(status === "complete" ? "Mark complete" : "Change glyph status", after);
    },

    setAdvance(key, advance) {
      const g = get().glyphs[key];
      if (!g || !Number.isFinite(advance)) return;
      const rounded = Math.max(0, Math.min(65535, Math.round(advance)));
      if (rounded === g.advanceWidth) return;
      commit("Change advance width", { [key]: { ...g, advanceWidth: rounded, updatedAt: Date.now() } });
    },

    setOption(key, value) {
      const project = get().project;
      if (!project) return;
      set({ project: { ...project, options: { ...project.options, [key]: value } } });
    },

    addCustomChar(cp) {
      const project = get().project;
      if (!project) return { ok: false, message: "No project is open." };
      if (!Number.isInteger(cp) || cp < 1 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        return { ok: false, message: "Enter a valid Unicode codepoint, for example U+4F60 or 你." };
      }
      if (!isDrawableCodePoint(cp) || isSpaceCodePoint(cp)) {
        return { ok: false, message: "Control characters and whitespace are generated by the font engine and cannot be drawn." };
      }
      if (project.customChars.includes(cp)) return { ok: true };
      for (const packId of project.packs) {
        for (const set of setsForPack(packId)) {
          if (set.cps.includes(cp)) return { ok: true };
        }
      }
      set({ project: { ...project, customChars: [...project.customChars, cp] } });
      return { ok: true };
    },

    undo() {
      const state = get();
      const entry = state.history[state.history.length - 1];
      if (!entry) return;
      const nextGlyphs = { ...state.glyphs };
      for (const [key, value] of Object.entries(entry.before)) {
        if (value === undefined) delete nextGlyphs[key];
        else nextGlyphs[key] = value;
      }
      set({ glyphs: nextGlyphs, history: state.history.slice(0, -1), redoStack: [...state.redoStack, entry] });
    },

    redo() {
      const state = get();
      const entry = state.redoStack[state.redoStack.length - 1];
      if (!entry) return;
      const nextGlyphs = { ...state.glyphs };
      for (const [key, value] of Object.entries(entry.after)) {
        if (value === undefined) delete nextGlyphs[key];
        else nextGlyphs[key] = value;
      }
      set({ glyphs: nextGlyphs, redoStack: state.redoStack.slice(0, -1), history: [...state.history, entry] });
    },
  };
});

export function formsForNewChar(cp: number): FormSlot[] {
  return requiredForms(cp);
}
