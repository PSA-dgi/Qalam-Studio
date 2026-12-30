import { useMemo, useRef, useState } from "react";
import type { GlyphData } from "../types";
import { useI18n } from "../i18n";
import { cn } from "../lib/cn";
import { formLabel } from "../lib/coverage";
import { bboxOfStrokes, bboxOfPolygons, polygonsToSvgPath, strokesToPolygons } from "../lib/strokes";
import { charName } from "../lib/names";
import { useStudio } from "../store/studio";
import { Button, IconButton } from "./ui";
import { Icon } from "./Icon";

const PX_PER_UNIT = 0.2;

/**
 * Multi-glyph arrangement: drag any selected cell to move every selected glyph by the
 * same delta, or use the keyboard arrows. Each glyph's advance width and sidebearings
 * are recalculated by the store's moveGlyphs action, and the move is one undo entry.
 */
export function ArrangeSheet({ onDone }: { onDone: () => void }) {
  const { tr, rtl } = useI18n();
  const project = useStudio((s) => s.project);
  const glyphs = useStudio((s) => s.glyphs);
  const keys = useStudio((s) => s.multiSelect);
  const moveGlyphs = useStudio((s) => s.moveGlyphs);
  const clearMultiSelect = useStudio((s) => s.clearMultiSelect);
  const [drag, setDrag] = useState({ dx: 0, dy: 0 });
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);

  const selected = useMemo(
    () =>
      keys
        .map((key) => glyphs[key])
        .filter((g): g is GlyphData => Boolean(g && g.strokes.length)),
    [keys, glyphs],
  );

  if (!project) return null;
  const m = project.metrics;
  const worldHeight = m.ascender - m.descender + 160;
  const keysOf = selected.map((g) => g.key);

  const finishDrag = (event?: React.PointerEvent<SVGSVGElement>): void => {
    const current = gesture.current;
    if (current && event && current.id !== event.pointerId && event.type !== "pointercancel") return;
    if (current && keysOf.length) {
      const dx = drag.dx;
      const dy = drag.dy;
      if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) {
        moveGlyphs(keysOf, Math.round(dx), Math.round(dy), `Arrange ${selected.length} glyphs`);
      }
    }
    gesture.current = null;
    setDrag({ dx: 0, dy: 0 });
    setDragging(false);
  };

  const nudge = (dx: number, dy: number): void => {
    if (!keysOf.length) return;
    moveGlyphs(keysOf, dx, dy, `Nudge ${selected.length} glyphs`);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? 50 : 10;
    const map: Record<string, [number, number] | undefined> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const delta = map[event.key];
    if (!delta) return;
    event.preventDefault();
    nudge(delta[0], delta[1]);
  };

  return (
    <section aria-label={tr("Arrange selected glyphs", "چیدمان گلیف‌های انتخاب‌شده")}>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rust/25 bg-rust-soft/60 px-4 py-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-rust/25 bg-paper-light text-rust-dark">
            <Icon name="move" size={15} />
          </span>
          <div>
            <p className="text-[12.5px] font-extrabold text-ink">
              {tr(`Drag to move ${selected.length} glyph${selected.length === 1 ? "" : "s"} together`, `${selected.length} گلیف را با هم جابه‌جا کنید`)}
            </p>
            <p className="mt-0.5 max-w-2xl text-[11.5px] leading-relaxed text-ink-soft">
              {tr(
                "The same delta is applied inside each glyph cell. Advance width and sidebearings are recalculated, one undo step covers the whole move, and the arrow keys nudge by 10 units (Shift: 50).",
                "یک جابه‌جایی یکسان درون سلول هر گلیف اعمال می‌شود. عرض پیشروی و فاصله‌های کناری دوباره محاسبه می‌شوند، یک مرحلهٔ واگرد کل حرکت را پوشش می‌دهد و کلیدهای جهت ۱۰ واحد (با Shift: ۵۰) جابه‌جا می‌کنند.",
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton icon="arrowLeft" label={tr("Nudge left 10 units", "۱۰ واحد به چپ")} onClick={() => nudge(-10, 0)} tone="light" />
          <div className="flex flex-col gap-1">
            <IconButton icon="arrowUp" label={tr("Nudge up 10 units", "۱۰ واحد به بالا")} onClick={() => nudge(0, 10)} tone="light" size="sm" />
            <IconButton icon="arrowDown" label={tr("Nudge down 10 units", "۱۰ واحد به پایین")} onClick={() => nudge(0, -10)} tone="light" size="sm" />
          </div>
          <IconButton icon="arrowRight" label={tr("Nudge right 10 units", "۱۰ واحد به راست")} onClick={() => nudge(10, 0)} tone="light" />
          <span className="mx-1 hidden h-7 w-px bg-rust/20 sm:block" />
          <Button variant="outline" size="sm" onClick={() => clearMultiSelect()}>
            {tr("Clear selection", "پاک‌کردن انتخاب")}
          </Button>
          <Button variant="dark" size="sm" onClick={onDone} icon="check">
            {tr("Done arranging", "پایان چیدمان")}
          </Button>
        </div>
      </div>

      {selected.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-line bg-paper-light/50 px-6 py-10 text-center">
          <p className="font-display text-xl font-semibold">{tr("No captured glyphs in this selection", "هیچ گلیف ثبت‌شده‌ای در این انتخاب نیست")}</p>
          <p className="mx-auto mt-2 max-w-lg text-[12.5px] leading-relaxed text-ink-soft">
            {tr("Select captured glyphs in the character map, then choose “Arrange selection” again.", "در نقشهٔ نویسه‌ها گلیف‌های ثبت‌شده را انتخاب کنید و سپس دوباره «چیدمان انتخاب» را بزنید.")}
          </p>
          <Button className="mt-4" variant="outline" onClick={onDone}>
            {tr("Back to character map", "بازگشت به نقشهٔ نویسه‌ها")}
          </Button>
        </div>
      ) : (
        <div
          tabIndex={0}
          onKeyDown={onKeyDown}
          role="group"
          aria-label={tr("Arrangement sheet. Focus here and use the arrow keys to nudge every selected glyph.", "برگهٔ چیدمان. اینجا را انتخاب کنید و با کلیدهای جهت همهٔ گلیف‌های انتخاب‌شده را جابه‌جا کنید.")}
          className="thin-scrollbar mt-4 max-h-[29rem] overflow-auto rounded-2xl border border-line bg-paper/60 p-4 focus-visible:ring-2 focus-visible:ring-rust"
        >
          <div className="flex min-w-min flex-wrap items-end justify-center gap-4">
            {selected.map((g) => {
              const displayAdvance = Math.max(g.advanceWidth > 0 ? g.advanceWidth : 600, 320);
              const polys = strokesToPolygons(g.strokes, project.options.inkWidth, project.options.pressure);
              const bbox = bboxOfPolygons(polys);
              const oldBBox = bboxOfStrokes(g.strokes);
              let liveAdvance = g.advanceWidth;
              if (bbox && oldBBox && g.advanceWidth > 0) {
                const oldRSB = Math.max(0, g.advanceWidth - oldBBox.xMax);
                liveAdvance = Math.max(0, Math.round(Math.max(0, bbox.xMax + drag.dx) + oldRSB));
              }
              const vbW = displayAdvance + 240;
              const widthPx = Math.round(vbW * PX_PER_UNIT);
              const heightPx = Math.round(worldHeight * PX_PER_UNIT);
              return (
                <figure key={g.key} className="flex flex-col items-center">
                  <svg
                    viewBox={`${-120} ${-(m.ascender + 80)} ${vbW} ${worldHeight}`}
                    width={widthPx}
                    height={heightPx}
                    className={cn("block touch-none select-none rounded-xl", dragging ? "cursor-grabbing" : "cursor-grab")}
                    role="img"
                    aria-label={`${rtl ? "جابه‌جایی" : "Drag to move"} ${charName(g.codePoint)} ${formLabel(g.form, rtl ? "fa" : "en")}`}
                    onPointerDown={(event) => {
                      if (event.pointerType === "mouse" && event.button !== 0) return;
                      event.preventDefault();
                      event.stopPropagation();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      gesture.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
                      setDragging(true);
                    }}
                    onPointerMove={(event) => {
                      const current = gesture.current;
                      if (!current || current.id !== event.pointerId) return;
                      const dx = (event.clientX - current.x) / PX_PER_UNIT;
                      const dy = -(event.clientY - current.y) / PX_PER_UNIT;
                      setDrag({ dx, dy });
                    }}
                    onPointerUp={(event) => finishDrag(event)}
                    onPointerCancel={(event) => finishDrag(event)}
                  >
                    <g transform="scale(1,-1)">
                      <rect x={0} y={m.descender} width={Math.max(g.advanceWidth, displayAdvance)} height={m.ascender - m.descender} fill="rgba(251,248,241,0.72)" stroke="none" />
                      <line x1={-120} x2={-120 + vbW} y1={0} y2={0} stroke="rgba(27,26,23,0.35)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
                      <line x1={0} x2={0} y1={m.descender} y2={m.ascender} stroke="rgba(27,26,23,0.12)" strokeWidth={1} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                      <line x1={g.advanceWidth} x2={g.advanceWidth} y1={m.descender} y2={m.ascender} stroke="rgba(201,80,42,0.65)" strokeWidth={1.2} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
                      <line x1={0} x2={Math.max(g.advanceWidth, displayAdvance)} y1={m.xHeight} y2={m.xHeight} stroke="rgba(31,107,88,0.25)" strokeWidth={1} strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
                      <g transform={`translate(${drag.dx} ${drag.dy})`}>
                        <path d={polygonsToSvgPath(polys)} fill="#1b1a17" fillRule="nonzero" />
                        {bbox && (
                          <rect
                            x={bbox.xMin}
                            y={m.descender}
                            width={Math.max(1, bbox.xMax - bbox.xMin)}
                            height={m.ascender - m.descender}
                            fill="none"
                            stroke="rgba(201,80,42,0.55)"
                            strokeWidth={1}
                            strokeDasharray="3 4"
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                      </g>
                    </g>
                  </svg>
                  <figcaption className="mt-2 max-w-[15rem] text-center">
                    <span className="block truncate text-[11.5px] font-extrabold text-ink" title={charName(g.codePoint)}>
                      {String.fromCodePoint(g.codePoint)} <span className="font-medium text-muted">· {formLabel(g.form, rtl ? "fa" : "en")}</span>
                    </span>
                    <span className="mt-0.5 block font-mono text-[9.5px] text-muted">
                      U+{g.codePoint.toString(16).toUpperCase().padStart(4, "0")} · {tr("advance", "پیشروی")} {liveAdvance}
                    </span>
                  </figcaption>
                </figure>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
