/** Core shared types for Qalam Studio. All coordinates are in font units (y up). */

export type Locale = "en" | "fa";

export type GlyphStatus = "missing" | "drawn" | "review" | "complete";
export type ArabicForm = "isol" | "init" | "medi" | "fina";
export type FormSlot = ArabicForm | "base";

export interface Point {
  x: number;
  y: number;
  /** Stylus pressure 0..1. Mouse input defaults to 0.5. */
  p?: number;
}

export interface Stroke {
  id: string;
  points: Point[];
}

export interface GlyphData {
  /** Stable key derived from the Unicode codepoint and optional positional form. */
  key: string;
  codePoint: number;
  form: FormSlot;
  strokes: Stroke[];
  advanceWidth: number;
  status: Exclude<GlyphStatus, "missing">;
  source: "hand" | "imported" | "synthetic";
  updatedAt: number;
}

export type MarkClass = "none" | "above" | "below";
export type JoinType = "dual" | "right" | "none";

export interface GlyphSlot {
  key: string;
  codePoint: number;
  form: FormSlot;
  /** Union of set ids that contain this character. */
  setIds: string[];
  packIds: string[];
  setLabel: string;
  mark: MarkClass;
  /** True for spacing combining marks (category Mc): they keep their advance width. */
  spacingMark: boolean;
  join: JoinType;
  /** True only on the cmap-mapped slot for a codepoint. */
  inCmap: boolean;
}

export interface Metrics {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  xHeight: number;
  capHeight: number;
}

export interface ProjectMeta {
  familyName: string;
  styleName: string;
  version: string;
  designer: string;
  license: string;
  description: string;
}

export interface LayoutOptions {
  autoLigatures: boolean;
  autoConjuncts: boolean;
  autoKerning: boolean;
  autoMarks: boolean;
  /** Base stroke weight in font units for turning centerlines into ink ribbons. */
  inkWidth: number;
  /** Use stylus pressure samples for variable-width ribbons when available. */
  pressure: boolean;
}

export interface Project {
  meta: ProjectMeta;
  metrics: Metrics;
  /** Enabled script pack ids. */
  packs: string[];
  /** Extra characters added through the composer. */
  customChars: number[];
  options: LayoutOptions;
}

export type Tool = "pen" | "select" | "erase" | "pan";

export interface BBox {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export type Poly = [number, number][];

export interface FrameGlyph {
  name: string;
  /** Present only for cmap-mapped glyphs. */
  unicode?: number;
  advanceWidth: number;
  contours: Poly[];
  /* Semantic identity, used by the layout generator. */
  codePoint?: number;
  form?: FormSlot;
  mark: MarkClass;
  spacingMark?: boolean;
  syntheticKind?: "ligature" | "conjunct" | "notdef" | "space";
  /** Layout group used for mark positioning of synthetic glyphs (e.g. an Indic pack id or 'arab'). */
  scriptGroup?: string;
}

export interface KerningPair {
  left: number;
  right: number;
  value: number;
}

export interface FontBuildIssue {
  severity: "error" | "warning" | "info";
  category: string;
  message: string;
  script?: string;
  glyphKeys?: string[];
}

export interface CoverageStats {
  total: number;
  missing: number;
  drawn: number;
  review: number;
  complete: number;
  captured: number;
  percentCaptured: number;
  percentComplete: number;
}
