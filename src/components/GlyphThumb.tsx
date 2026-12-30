import { useMemo } from "react";
import type { GlyphData } from "../types";
import { bboxOfPolygons, polygonsToSvgPath, strokesToPolygons } from "../lib/strokes";
import { cn } from "../lib/cn";

/** A filled, WYSIWYG thumbnail of a glyph's current ink ribbons. */
export function GlyphThumb({
  glyph,
  inkWidth = 46,
  pressure = true,
  className,
  preserveAspect = "xMidYMid meet",
}: {
  glyph: GlyphData | undefined;
  inkWidth?: number;
  pressure?: boolean;
  className?: string;
  preserveAspect?: string;
}) {
  const polys = useMemo(() => (glyph && glyph.strokes.length ? strokesToPolygons(glyph.strokes, inkWidth, pressure) : []), [glyph, inkWidth, pressure]);
  const bbox = useMemo(() => bboxOfPolygons(polys), [polys]);

  if (!polys.length || !bbox) return null;
  const pad = Math.max(14, inkWidth * 0.5);
  const x = bbox.xMin - pad;
  const yTop = -(bbox.yMax + pad);
  const w = Math.max(24, bbox.xMax - bbox.xMin + pad * 2);
  const h = Math.max(24, bbox.yMax - bbox.yMin + pad * 2);
  return (
    <svg viewBox={`${x} ${yTop} ${w} ${h}`} preserveAspectRatio={preserveAspect} className={cn("block overflow-visible", className)} aria-hidden focusable="false">
      <g transform="scale(1,-1)">
        <path d={polys.map((p) => polygonsToSvgPath([p])).join("")} fill="currentColor" fillRule="nonzero" />
      </g>
    </svg>
  );
}
