import type { FontBuildIssue, GlyphData, GlyphSlot, Project, ProjectMeta } from "../types";
import { allMetricErrors } from "./metrics";
import { buildFont, type FontBuildResult } from "./fontBuilder";
import { isSlotDrawable, slotsForProject, baseStatus, computeCoverage, slotStatus } from "./coverage";
import { ch, glyphKey, hex, isArabicForm, isMc, isMn, splitGraphemes } from "./unicode";
import { polygonsOverlap } from "./strokes";

export interface ValidationCheck {
  id: string;
  label: string;
  status: "pass" | "warn" | "fail";
  detail: string;
}

export interface MissingGlyphInfo {
  key: string;
  ch: string;
  codePoint: number;
  hex: string;
  form: string;
  setLabel: string;
  setId: string;
  packId: string;
}

export interface ValidationReport {
  generatedAt: number;
  issues: FontBuildIssue[];
  checks: ValidationCheck[];
  missingGlyphs: MissingGlyphInfo[];
  counts: { error: number; warning: number; info: number };
  build?: {
    ok: boolean;
    glyphCount: number;
    cmapCount: number;
    gsubFeatures: string[];
    gposFeatures: string[];
    gsubScripts: string[];
    gposScripts: string[];
    kernPairs: number;
    syntheticGlyphs: number;
    presentByScript: Record<string, { gsub: string[]; gpos: string[] }>;
    buildTimeMs: number;
    missingFeatures: Array<{ packId: string; scriptTag: string; table: string; feature: string; hint: string; optional?: boolean }>;
  };
  coverage: { percentCaptured: number; percentComplete: number; total: number; captured: number };
}

function slotIsMark(slot: GlyphSlot | undefined, cp: number): boolean {
  return Boolean(slot && (slot.mark !== "none" || isMn(cp)));
}

export function validateProject(project: Project, glyphs: Record<string, GlyphData>): ValidationReport {
  const issues: FontBuildIssue[] = [];
  const checks: ValidationCheck[] = [];
  const table = slotsForProject(project);
  const add = (severity: FontBuildIssue["severity"], category: string, message: string, extra: Partial<FontBuildIssue> = {}): void => {
    issues.push({ severity, category, message, ...extra });
  };

  const glyphEntries = Object.values(glyphs).filter((g) => table.byKey.has(g.key) || isSlotDrawable(g.codePoint));
  const allSlots = table.slots;
  const cov = computeCoverage(allSlots, glyphs);

  /* ---------- Missing glyph slots ---------- */
  const missingGlyphs: MissingGlyphInfo[] = [];
  const missingBySet = new Map<string, { setLabel: string; count: number; total: number }>();
  for (const slot of allSlots) {
    const info = { setLabel: slot.setLabel, setId: slot.setIds[0], packId: slot.packIds[0] };
    const group = missingBySet.get(info.setId) ?? { setLabel: info.setLabel, count: 0, total: 0 };
    group.total += 1;
    if (slotStatus(slot, glyphs) === "missing") {
      group.count += 1;
      missingBySet.set(info.setId, group);
      missingGlyphs.push({
        key: slot.key,
        ch: ch(slot.codePoint),
        codePoint: slot.codePoint,
        hex: hex(slot.codePoint),
        form: slot.form,
        setLabel: slot.setLabel,
        setId: slot.setIds[0],
        packId: slot.packIds[0],
      });
    } else {
      missingBySet.set(info.setId, group);
    }
  }
  for (const [setId, group] of missingBySet) {
    if (group.count > 0) {
      add("error", "missing-glyphs", `${group.count} of ${group.total} glyph slots missing in “${group.setLabel}” (${setId}).`, { glyphKeys: [] });
    }
  }

  /* ---------- Contextual / positional forms ---------- */
  let incompleteForms = 0;
  for (const [cp, slots] of table.byCodePoint) {
    if (slots.length <= 1) continue;
    const forms = slots.filter((s) => isArabicForm(s.form));
    if (forms.length <= 1) continue;
    const captured = forms.some((s) => glyphs[s.key]);
    const missing = forms.filter((s) => !glyphs[s.key]);
    if (captured && missing.length) {
      incompleteForms += 1;
      const labels = missing.map((s) => s.form).join(", ");
      add("error", "missing-positional-forms", `Positional forms incomplete for «${ch(cp)}» (U+${hex(cp, 6)}): missing ${labels}.`, {
        glyphKeys: missing.map((s) => glyphKey(cp, s.form)),
        script: "arab",
      });
    }
  }
  checks.push({
    id: "positional-forms",
    label: "Contextual & positional forms",
    status: incompleteForms ? "fail" : "pass",
    detail: incompleteForms
      ? `${incompleteForms} Arabic-script letter(s) have only some of their required joining forms.`
      : "No partially captured joining forms. (Missing entirely undrawn letters are listed under missing glyphs.)",
  });

  /* ---------- Empty glyphs ---------- */
  let emptyCount = 0;
  let build: FontBuildResult | undefined;
  let buildError = "";
  try {
    build = buildFont(project, glyphs, { ttf: true });
  } catch (err) {
    buildError = err instanceof Error ? err.message : String(err);
  }
  const emptyGlyphObjects: typeof glyphEntries = [];
  if (build) {
    for (const g of glyphEntries) {
      const frame = build.layout.glyphs.find((fg) => fg.name === (g.form === "base" ? `uni${hex(g.codePoint)}` : `uni${hex(g.codePoint)}.${g.form}`));
      const hasContours = frame ? frame.contours.length > 0 : g.strokes.length > 0;
      if (g.strokes.length === 0 || !hasContours) {
        emptyCount += 1;
        emptyGlyphObjects.push(g);
      }
    }
  }
  for (const g of emptyGlyphObjects) {
    add("error", "empty-glyphs", `Empty glyph: «${ch(g.codePoint)}» (U+${hex(g.codePoint, 6)}, ${g.key}) has no ink.`, { glyphKeys: [g.key] });
  }
  checks.push({
    id: "empty-glyphs",
    label: "Empty glyphs",
    status: emptyCount ? "fail" : "pass",
    detail: emptyCount ? `${emptyCount} captured glyph(s) contain no ink.` : "Every captured glyph contains ink.",
  });

  /* ---------- Glyph metrics ---------- */
  let metricErrors = 0;
  const metaErrors = allMetricErrors(project.metrics, project.meta);
  for (const message of metaErrors) {
    metricErrors += 1;
    add("error", "invalid-metrics", `Project metrics: ${message}`);
  }
  for (const g of glyphEntries) {
    const slot = table.byKey.get(g.key);
    const issuesBefore = metricErrors;
    const adv = g.advanceWidth;
    if (!Number.isFinite(adv) || adv < 0) {
      metricErrors += 1;
      add("error", "invalid-metrics", `Invalid advance width for «${ch(g.codePoint)}» (${g.key}): ${adv}.`, { glyphKeys: [g.key] });
    } else if (slotIsMark(slot, g.codePoint) && adv !== 0) {
      add("warning", "invalid-metrics", `Mark «${ch(g.codePoint)}» (${g.key}) has advance ${adv}; combining marks attach with zero advance.`, { glyphKeys: [g.key] });
    } else if (!slotIsMark(slot, g.codePoint) && adv === 0 && g.strokes.length > 0) {
      metricErrors += 1;
      add("error", "invalid-metrics", `Zero advance width for non-mark glyph «${ch(g.codePoint)}» (${g.key}).`, { glyphKeys: [g.key] });
    } else if (adv > project.metrics.unitsPerEm * 2) {
      add("warning", "invalid-metrics", `Advance width ${adv} for ${g.key} exceeds twice the em (${project.metrics.unitsPerEm * 2}).`, { glyphKeys: [g.key] });
    }
    if (metricErrors === issuesBefore && build) {
      // Bounding-box escalation beyond the configured vertical metrics (warnings only).
      const frame = build.layout.glyphs[build.layout.glyphIdByKey.get(g.key) ?? -1];
      if (frame && frame.contours.length) {
        let yMin = Infinity;
        let yMax = -Infinity;
        for (const poly of frame.contours) for (const [, y] of poly) { yMin = Math.min(yMin, y); yMax = Math.max(yMax, y); }
        const m = project.metrics;
        if (yMax > m.ascender + 500 || yMin < m.descender - 500) {
          add("warning", "invalid-metrics", `Ink of ${g.key} extends far outside the em box (y ${Math.round(yMin)}…${Math.round(yMax)}).`, { glyphKeys: [g.key] });
        }
      }
    }
  }
  if (glyphEntries.length === 0) {
    add("warning", "invalid-metrics", "No glyphs captured yet; metrics validated against defaults only.");
  }
  checks.push({
    id: "metrics",
    label: "Metric sanity",
    status: metaErrors.length ? "fail" : metricErrors ? "fail" : "pass",
    detail: metaErrors.length || metricErrors ? `${metricErrors} metric problem(s) found.` : `Vertical metrics valid (UPM ${project.metrics.unitsPerEm}, ascender ${project.metrics.ascender}, descender ${project.metrics.descender}).`,
  });

  /* ---------- Contours: closure/degeneracy + overlap ---------- */
  let badContours = 0;
  let overlapGlyphs = 0;
  if (build) {
    for (const [gid, g] of build.layout.glyphs.entries()) {
      if (gid === 0) continue;
      for (const poly of g.contours) {
        if (!poly || poly.length < 3) badContours += 1;
        else if (poly.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) badContours += 1;
        else {
          let area = 0;
          for (let i = 0; i < poly.length; i += 1) {
            const [x1, y1] = poly[i];
            const [x2, y2] = poly[(i + 1) % poly.length];
            area += x1 * y2 - x2 * y1;
          }
          if (Math.abs(area / 2) < 0.5) badContours += 1;
        }
      }
      if (!g.syntheticKind) {
        let count = 0;
        for (let a = 0; a < g.contours.length; a += 1) {
          for (let b = a + 1; b < g.contours.length; b += 1) {
            if (polygonsOverlap(g.contours[a], g.contours[b])) count += 1;
          }
        }
        if (count > 0) {
          overlapGlyphs += 1;
          const userKey = build.layout.glyphs[gid].name.replace(/^uni/, "").toLowerCase();
          const originalKey = Object.keys(glyphs).find((k) => k.toLowerCase().replace(/^0+/, "") === userKey.replace(/^0+/, "") || glyphKey(g.codePoint ?? 0, g.form ?? "base").toLowerCase() === k.toLowerCase());
          add("warning", "overlapping-contours", `Overlapping contours in ${g.name}${originalKey ? ` (${originalKey})` : ""}: ${count} pair(s) intersect.`, {
            glyphKeys: originalKey ? [originalKey] : [],
          });
        }
      }
    }
  }
  if (build) {
    add(badContours ? "error" : "info", "open-contours", badContours ? `${badContours} degenerate or non-closed contour(s) found.` : "No open contours: every stroke is converted to a closed ink ribbon and every contour has at least three points and non-zero area.");
  }
  checks.push({
    id: "contours",
    label: "Open / degenerate contours",
    status: badContours ? "fail" : "pass",
    detail: badContours ? `${badContours} bad contour(s).` : "All glyph contours are closed and non-degenerate.",
  });
  checks.push({
    id: "overlaps",
    label: "Overlapping contours",
    status: overlapGlyphs ? "warn" : "pass",
    detail: overlapGlyphs ? `${overlapGlyphs} glyph(s) contain intersecting ink contours; they render, but may hint poorly.` : "No intersecting ink ribbons detected.",
  });

  /* ---------- Cmap & build ---------- */
  if (!build) {
    add("error", "font-build", `Font build failed: ${buildError || "unknown error"}`);
    checks.push({ id: "font-build", label: "Font build", status: "fail", detail: buildError || "Font build failed." });
    checks.push({ id: "cmap", label: "Cmap coverage", status: "fail", detail: "Not checked because the font did not build." });
  } else {
    add(build.errors.length ? "warning" : "info", "font-build", build.errors.length ? `Font built with notes: ${build.errors.join("; ")}` : `TrueType font built in ${build.buildTimeMs} ms: ${build.glyphCount} glyphs, ${build.cmapCount} cmap entries.`);
    checks.push({
      id: "font-build",
      label: "Font build",
      status: build.errors.length ? "warn" : "pass",
      detail: `${build.glyphCount} glyphs, ${build.cmapCount} cmap entries, ${build.layout.gsubFeatures.length} GSUB feature(s), ${build.layout.gposFeatures.length} GPOS feature(s).`,
    });
    let cmapBroken = 0;
    for (const slot of allSlots) {
      if (!slot.inCmap) continue;
      if (!glyphs[slot.key]) continue;
      const gid = build.cmapMapping.get(slot.codePoint);
      const expectedGid = build.layout.glyphIdByKey.get(slot.key);
      if (gid === undefined) {
        cmapBroken += 1;
        add("error", "cmap", `Broken cmap: «${ch(slot.codePoint)}» (U+${hex(slot.codePoint, 6)}) is captured as ${slot.key} but absent from cmap.`, { glyphKeys: [slot.key] });
      } else if (expectedGid !== undefined && gid !== expectedGid) {
        cmapBroken += 1;
        add("error", "cmap", `Broken cmap: U+${hex(slot.codePoint, 6)} points to glyph ${gid} instead of the isolated/base glyph ${expectedGid}.`, { glyphKeys: [slot.key] });
      }
    }
    const mappedCodepoints = new Set(build.cmapMapping.keys());
    for (const g of Object.values(glyphs)) {
      const slot = table.byKey.get(g.key);
      if (!slot?.inCmap) continue;
      if (!mappedCodepoints.has(g.codePoint)) {
        // Already reported above when missing; this guards against duplicate records.
        if (!cmapBroken) {
          cmapBroken += 1;
          add("error", "cmap", `Broken cmap: captured glyph ${g.key} is not reachable from any Unicode codepoint.`, { glyphKeys: [g.key] });
        }
      }
    }
    checks.push({
      id: "cmap",
      label: "Cmap coverage",
      status: cmapBroken ? "fail" : "pass",
      detail: cmapBroken ? `${cmapBroken} cmap problem(s).` : `Every captured, cmap-bearing glyph slot is present in the exported cmap (${build.cmapCount} entries).`,
    });

    /* ---------- GSUB / GPOS features for claimed scripts ---------- */
    for (const m of build.layout.missingFeatures) {
      add(m.optional ? "info" : "warning", "layout-features", `Missing ${m.table} ${m.feature} for script ${m.scriptTag} (pack “${m.packId}”): ${m.hint}`, {
        script: m.scriptTag,
      });
    }
    const featureIssueCount = build.layout.missingFeatures.filter((m) => !m.optional).length;
    checks.push({
      id: "layout-features",
      label: "GSUB / GPOS features for claimed scripts",
      status: featureIssueCount ? "warn" : "pass",
      detail: featureIssueCount
        ? `${featureIssueCount} required feature(s) are not built yet. GSUB: [${build.layout.gsubFeatures.join(", ") || "—"}]; GPOS: [${build.layout.gposFeatures.join(", ") || "—"}].`
        : `All contracted features are present. GSUB: [${build.layout.gsubFeatures.join(", ") || "—"}]; GPOS: [${build.layout.gposFeatures.join(", ") || "—"}].`,
    });
  }

  checks.push({
    id: "coverage",
    label: "Character coverage",
    status: cov.missing ? "warn" : "pass",
    detail: `${cov.captured} of ${cov.total} required glyph slots captured (${cov.percentCaptured}%), ${cov.percentComplete}% marked complete.`,
  });

  const rank: Record<FontBuildIssue["severity"], number> = { error: 0, warning: 1, info: 2 };
  issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
  const counts = {
    error: issues.filter((i) => i.severity === "error").length,
    warning: issues.filter((i) => i.severity === "warning").length,
    info: issues.filter((i) => i.severity === "info").length,
  };

  return {
    generatedAt: Date.now(),
    issues,
    checks,
    missingGlyphs,
    counts,
    build: build
      ? {
          ok: true,
          glyphCount: build.glyphCount,
          cmapCount: build.cmapCount,
          gsubFeatures: build.layout.gsubFeatures,
          gposFeatures: build.layout.gposFeatures,
          gsubScripts: build.layout.gsubScripts,
          gposScripts: build.layout.gposScripts,
          kernPairs: build.layout.kernPairs.length,
          syntheticGlyphs: build.layout.syntheticCount,
          presentByScript: build.layout.presentByScript,
          buildTimeMs: build.buildTimeMs,
          missingFeatures: build.layout.missingFeatures,
        }
      : undefined,
    coverage: { percentCaptured: cov.percentCaptured, percentComplete: cov.percentComplete, total: cov.total, captured: cov.captured },
  };
}

export function missingGlyphSummary(report: ValidationReport): Array<{ label: string; count: number; chars: string; keys: string[] }> {
  const groups = new Map<string, { label: string; count: number; chars: string[]; keys: string[] }>();
  for (const m of report.missingGlyphs) {
    const key = `${m.packId}:${m.setId}`;
    const g = groups.get(key) ?? { label: m.setLabel, count: 0, chars: [], keys: [] };
    g.count += 1;
    g.chars.push(m.form === "base" || m.form === "isol" ? m.ch : `${m.ch}(${m.form[0]})`);
    g.keys.push(m.key);
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ label: g.label, count: g.count, chars: g.chars.join(" "), keys: g.keys }));
}

/** Splits text into codepoint information for the preview coverage hint. */
export function textCoverageInfo(text: string, project: Project, glyphs: Record<string, GlyphData>): { missing: number[]; covered: number[] } {
  const table = slotsForProject(project);
  const missing: number[] = [];
  const covered: number[] = [];
  for (const grapheme of splitGraphemes(text)) {
    for (const char of [...grapheme]) {
      const cp = char.codePointAt(0)!;
      if (cp === 0x200c || cp === 0x200d || /\s/u.test(char)) continue;
      const slots = table.byCodePoint.get(cp);
      if (!slots) {
        missing.push(cp);
        continue;
      }
      if (baseStatus(slots, glyphs) === "missing") missing.push(cp);
      else covered.push(cp);
    }
  }
  return { missing, covered };
}

export function codepointLabel(cp: number): string {
  return `U+${hex(cp, 6)}`;
}

/** Type guard used by the character map and tests. */
export function isCaptured(glyph: GlyphData | undefined): glyph is GlyphData {
  return Boolean(glyph);
}

export function unusedMeta(_meta?: ProjectMeta, _isMcUnused?: typeof isMc): void {
  /* reserved */
}
