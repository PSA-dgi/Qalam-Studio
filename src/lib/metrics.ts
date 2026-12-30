import type { Metrics, ProjectMeta } from "../types";

export function allMetricErrors(metrics: Metrics, meta: ProjectMeta): string[] {
  const errs: string[] = [];
  if (!meta.familyName.trim()) errs.push("Family name is required.");
  if (!meta.styleName.trim()) errs.push("Style name is required.");
  if (!Number.isFinite(metrics.unitsPerEm) || metrics.unitsPerEm < 16 || metrics.unitsPerEm > 16384) errs.push("unitsPerEm must be between 16 and 16384.");
  if (!Number.isFinite(metrics.ascender) || metrics.ascender <= 0) errs.push("Ascender must be positive.");
  if (!Number.isFinite(metrics.descender) || metrics.descender >= 0) errs.push("Descender must be negative.");
  if (!Number.isFinite(metrics.xHeight) || metrics.xHeight < 0 || metrics.xHeight > metrics.ascender) errs.push("x-height must be between 0 and the ascender.");
  if (!Number.isFinite(metrics.capHeight) || metrics.capHeight < 0 || metrics.capHeight > metrics.ascender) errs.push("Cap height must be between 0 and the ascender.");
  if (metrics.ascender - metrics.descender > metrics.unitsPerEm * 4) errs.push("Vertical metrics span more than four ems.");
  return errs;
}
