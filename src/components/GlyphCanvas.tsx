import { useEffect, useRef, useState } from "react";
import type { GlyphData, Metrics, Point, Stroke, Tool } from "../types";
import { bboxOfPolygons, bboxOfStrokes, distanceToStroke, finishStroke, polygonsToSvgPath, strokeToPolygon, strokesToPolygons } from "../lib/strokes";
import { IconButton } from "./ui";
import { Icon } from "./Icon";

export interface CanvasLabels {
  ascender: string;
  capHeight: string;
  xHeight: string;
  baseline: string;
  descender: string;
  advance: string;
  zoomIn: string;
  zoomOut: string;
  fit: string;
  empty: string;
  canvasAria: string;
  rtlHint: string;
  advanceWord: string;
}

interface GlyphCanvasProps {
  glyph: GlyphData | undefined;
  slotKey: string;
  slotAdvance: number;
  inkWidth: number;
  pressure: boolean;
  metrics: Metrics;
  tool: Tool;
  contourEdit: boolean;
  selectedStrokeId: string | null;
  onSelectStroke: (id: string | null) => void;
  onAddStroke: (points: Point[]) => void;
  onRemoveStrokes: (ids: string[]) => void;
  onMoveGlyph: (dx: number, dy: number) => void;
  onMoveStroke: (strokeId: string, dx: number, dy: number) => void;
  isRtl: boolean;
  labels: CanvasLabels;
}

type Gesture =
  | { kind: "draw"; pointerId: number }
  | { kind: "erase"; pointerId: number; ids: Set<string> }
  | { kind: "pan"; pointerId: number; startX: number; startY: number; baseCx: number; baseCy: number; baseK: number }
  | { kind: "glyph"; pointerId: number; startWorld: { x: number; y: number } }
  | { kind: "contour"; pointerId: number; startWorld: { x: number; y: number }; strokeId: string };

interface LocalDrag {
  kind: "glyph" | "contour";
  dx: number;
  dy: number;
  strokeId?: string;
}

const MIN_K = 0.35;
const MAX_K = 10;

function snap(value: number, shift: boolean): number {
  return shift ? Math.round(value / 10) * 10 : value;
}

function insideBBox(p: { x: number; y: number }, b: { xMin: number; yMin: number; xMax: number; yMax: number }, pad: number): boolean {
  return p.x >= b.xMin - pad && p.x <= b.xMax + pad && p.y >= b.yMin - pad && p.y <= b.yMax + pad;
}

export function GlyphCanvas({
  glyph,
  slotKey,
  slotAdvance,
  inkWidth,
  pressure,
  metrics,
  tool,
  contourEdit,
  selectedStrokeId,
  onSelectStroke,
  onAddStroke,
  onRemoveStrokes,
  onMoveGlyph,
  onMoveStroke,
  isRtl,
  labels,
}: GlyphCanvasProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ cx: 300, cy: 250, k: 2.3 });
  const [draft, setDraft] = useState<Point[]>([]);
  const draftRef = useRef<Point[]>([]);
  const [drag, setDrag] = useState<LocalDrag | null>(null);
  const [erasing, setErasing] = useState<Set<string>>(new Set());
  const [panning, setPanning] = useState(false);
  const gestureRef = useRef<Gesture | null>(null);
  const fitRef = useRef<() => void>(() => {});

  // Keep the latest fit routine in a ref; it runs on slot/size/metric changes only.
  fitRef.current = () => {
    const el = rootRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (w < 20 || h < 20) return;
    const adv = glyph && glyph.advanceWidth > 0 ? glyph.advanceWidth : slotAdvance > 0 ? slotAdvance : 600;
    const worldW = adv + 250;
    const worldH = metrics.ascender - metrics.descender + 190;
    const k = Math.max(worldW / w, worldH / h);
    setView({ cx: adv / 2, cy: (metrics.ascender + metrics.descender) / 2 + 8, k });
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = (): void => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    fitRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotKey, size.w, size.h, metrics.ascender, metrics.descender, slotAdvance]);

  useEffect(() => {
    gestureRef.current = null;
    draftRef.current = [];
    setDraft([]);
    setDrag(null);
    setErasing(new Set());
    setPanning(false);
  }, [slotKey]);

  const w = size.w || 800;
  const h = size.h || 560;
  const k = view.k;
  const vbW = w * k;
  const vbH = h * k;
  const x0 = view.cx - vbW / 2;
  const x1 = view.cx + vbW / 2;
  const worldBottom = view.cy - vbH / 2;
  const worldTop = view.cy + vbH / 2;
  const yTopScreen = -worldTop;

  /* ---------------- Current display geometry ---------------- */
  const sourceStrokes = glyph?.strokes ?? [];
  const displayStrokes: Stroke[] = sourceStrokes
    .filter((s) => !erasing.has(s.id))
    .map((s) => {
      if (drag && (drag.kind === "glyph" || (drag.kind === "contour" && drag.strokeId === s.id))) {
        return { ...s, points: s.points.map((p) => ({ ...p, x: p.x + drag.dx, y: p.y + drag.dy })) };
      }
      return s;
    });
  const polys = strokesToPolygons(displayStrokes, inkWidth, pressure);
  const inkBBox = bboxOfPolygons(polys);
  const selectionBBox = inkBBox;
  const baseAdvance = glyph ? glyph.advanceWidth : slotAdvance;
  let liveAdvance = baseAdvance;
  if (drag && drag.kind === "glyph" && glyph && glyph.advanceWidth > 0) {
    const oldB = bboxOfStrokes(glyph.strokes);
    const nb = inkBBox;
    if (oldB && nb) liveAdvance = Math.max(0, Math.round(nb.xMax + Math.max(0, glyph.advanceWidth - oldB.xMax)));
  }
  const cellAdvance = liveAdvance > 0 ? liveAdvance : Math.max(slotAdvance, 600);
  const selectedStroke = contourEdit && selectedStrokeId ? displayStrokes.find((s) => s.id === selectedStrokeId) : undefined;
  const selectedPoly = selectedStroke ? strokeToPolygon(selectedStroke, inkWidth, pressure) : null;
  const hasInk = polys.length > 0 || draft.length > 0;

  /* ---------------- Coordinate mapping ---------------- */
  const toWorld = (clientX: number, clientY: number): { x: number; y: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: view.cx + (clientX - rect.left - rect.width / 2) * k,
      y: view.cy + (rect.height / 2 - (clientY - rect.top)) * k,
    };
  };

  const withPressure = (event: PointerEvent | React.PointerEvent<SVGSVGElement>, world: { x: number; y: number }): Point => {
    const native = "nativeEvent" in event && event.nativeEvent instanceof PointerEvent ? event.nativeEvent : (event as PointerEvent);
    const raw = typeof native.pressure === "number" ? native.pressure : 0.5;
    const p = raw > 0 ? raw : 0.5;
    return pressure ? { x: world.x, y: world.y, p } : { x: world.x, y: world.y };
  };

  const appendDraft = (point: Point): void => {
    const list = draftRef.current;
    const last = list[list.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < 2.0) return;
    if (list.length >= 4000) return;
    list.push(point);
    draftRef.current = list;
    setDraft([...list]);
  };

  const hitStrokeIds = (world: { x: number; y: number }): string[] => {
    const radius = Math.max(inkWidth * 0.65, 9 * k);
    const ids: string[] = [];
    for (const s of sourceStrokes) {
      if (distanceToStroke(world.x, world.y, s) <= radius) ids.push(s.id);
    }
    return ids;
  };

  const nearestStrokeId = (world: { x: number; y: number }): string | null => {
    const radius = Math.max(inkWidth * 0.7, 10 * k);
    let best: string | null = null;
    let bestDist = radius;
    for (const s of sourceStrokes) {
      const d = distanceToStroke(world.x, world.y, s);
      if (d < bestDist) {
        bestDist = d;
        best = s.id;
      }
    }
    return best;
  };

  const computeDelta = (start: { x: number; y: number }, clientX: number, clientY: number, shift: boolean): { dx: number; dy: number } => {
    const cur = toWorld(clientX, clientY);
    return { dx: snap(cur.x - start.x, shift), dy: snap(cur.y - start.y, shift) };
  };

  /* ---------------- Pointer handling ---------------- */
  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (!event.isPrimary) return;
    if (gestureRef.current) return;
    event.preventDefault();
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    const world = toWorld(event.clientX, event.clientY);

    if (tool === "pan") {
      gestureRef.current = { kind: "pan", pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, baseCx: view.cx, baseCy: view.cy, baseK: k };
      setPanning(true);
      return;
    }

    if (tool === "pen") {
      gestureRef.current = { kind: "draw", pointerId: event.pointerId };
      draftRef.current = [];
      appendDraft(withPressure(event, world));
      return;
    }

    if (tool === "erase") {
      const ids = new Set(hitStrokeIds(world));
      gestureRef.current = { kind: "erase", pointerId: event.pointerId, ids };
      if (ids.size) setErasing(new Set(ids));
      return;
    }

    // Select / Move tool
    if (contourEdit) {
      const id = nearestStrokeId(world);
      onSelectStroke(id);
      if (id) {
        gestureRef.current = { kind: "contour", pointerId: event.pointerId, startWorld: world, strokeId: id };
        setDrag({ kind: "contour", dx: 0, dy: 0, strokeId: id });
      }
      return;
    }
    if (selectionBBox && insideBBox(world, selectionBBox, inkWidth * 0.5)) {
      gestureRef.current = { kind: "glyph", pointerId: event.pointerId, startWorld: world };
      setDrag({ kind: "glyph", dx: 0, dy: 0 });
    }
  };

  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>): void => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== event.pointerId) return;

    if (g.kind === "draw") {
      const native = event.nativeEvent;
      const coalesced = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
      const events = coalesced.length ? coalesced : [native];
      for (const ev of events) {
        const world = toWorld(ev.clientX, ev.clientY);
        appendDraft(withPressure(ev, world));
      }
      return;
    }
    if (g.kind === "pan") {
      const dxPx = event.clientX - g.startX;
      const dyPx = event.clientY - g.startY;
      setView({ cx: g.baseCx - dxPx * g.baseK, cy: g.baseCy + dyPx * g.baseK, k: g.baseK });
      return;
    }
    if (g.kind === "erase") {
      const world = toWorld(event.clientX, event.clientY);
      const ids = new Set(g.ids);
      for (const id of hitStrokeIds(world)) ids.add(id);
      if (ids.size !== g.ids.size) {
        g.ids = ids;
        setErasing(new Set(ids));
      }
      return;
    }
    if (g.kind === "glyph" || g.kind === "contour") {
      const { dx, dy } = computeDelta(g.startWorld, event.clientX, event.clientY, event.shiftKey);
      setDrag(g.kind === "glyph" ? { kind: "glyph", dx, dy } : { kind: "contour", dx, dy, strokeId: g.strokeId });
    }
  };

  const finishPointer = (event: React.PointerEvent<SVGSVGElement>, cancelled: boolean): void => {
    const g = gestureRef.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gestureRef.current = null;

    if (g.kind === "draw") {
      const points = draftRef.current;
      draftRef.current = [];
      setDraft([]);
      if (!cancelled && points.length) {
        const finished = finishStroke(points, 2.5, true, 1.7);
        if (finished.length) onAddStroke(finished);
      }
      return;
    }
    if (g.kind === "pan") {
      setPanning(false);
      return;
    }
    if (g.kind === "erase") {
      setErasing(new Set());
      if (!cancelled && g.ids.size) onRemoveStrokes([...g.ids]);
      return;
    }
    if (g.kind === "glyph") {
      if (!cancelled) {
        const { dx, dy } = computeDelta(g.startWorld, event.clientX, event.clientY, event.shiftKey);
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) onMoveGlyph(dx, dy);
      }
      setDrag(null);
      return;
    }
    if (g.kind === "contour") {
      if (!cancelled) {
        const { dx, dy } = computeDelta(g.startWorld, event.clientX, event.clientY, event.shiftKey);
        if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5) onMoveStroke(g.strokeId, dx, dy);
      }
      setDrag(null);
    }
  };

  /* ---------------- Zoom controls ---------------- */
  const zoomBy = (factor: number): void => {
    setView((v) => ({ ...v, k: Math.min(MAX_K, Math.max(MIN_K, v.k * factor)) }));
  };

  /* ---------------- Render helpers ---------------- */
  const cursor = tool === "pan" ? (panning ? "grabbing" : "grab") : tool === "pen" || tool === "erase" ? "crosshair" : contourEdit ? "default" : "grab";
  // Grid and guides snap to whole font units so pointer positions stay exact; a rounded
  // grid would introduce sub-unit drift between the pointer and the stored stroke.
  const gridLines: React.ReactNode[] = [];
  const gx0 = Math.ceil(x0 / 100) * 100;
  for (let x = gx0; x <= x1; x += 100) {
    gridLines.push(<line key={`gx${x}`} x1={x} x2={x} y1={Math.round(worldBottom)} y2={Math.round(worldTop)} stroke="#1b1a17" strokeWidth={0.6} opacity={0.055} vectorEffect="non-scaling-stroke" />);
  }
  const gy0 = Math.ceil(worldBottom / 100) * 100;
  for (let y = gy0; y <= worldTop; y += 100) {
    gridLines.push(<line key={`gy${y}`} x1={Math.round(x0)} x2={Math.round(x1)} y1={y} y2={y} stroke="#1b1a17" strokeWidth={0.6} opacity={0.055} vectorEffect="non-scaling-stroke" />);
  }
  const guideX = Math.round(x0);
  const guideXMax = Math.round(x1);

  const guides: Array<{ value: number; label: string; stroke: string; dash?: string; opacity: number; width: number }> = [
    { value: metrics.ascender, label: `${labels.ascender} ${metrics.ascender}`, stroke: "#1b1a17", dash: "2 6", opacity: 0.28, width: 1 },
    { value: metrics.capHeight, label: `${labels.capHeight} ${metrics.capHeight}`, stroke: "#2c3e5a", dash: "7 5", opacity: 0.34, width: 1 },
    { value: metrics.xHeight, label: `${labels.xHeight} ${metrics.xHeight}`, stroke: "#1f6b58", dash: "4 5", opacity: 0.4, width: 1 },
    { value: 0, label: `${labels.baseline} 0`, stroke: "#1b1a17", opacity: 0.5, width: 1.25 },
    { value: metrics.descender, label: `${labels.descender} ${metrics.descender}`, stroke: "#1b1a17", dash: "2 6", opacity: 0.24, width: 1 },
  ].filter((g) => g.value > worldBottom - 60 * k && g.value < worldTop + 60 * k);

  const guideLabelY = (value: number): number => {
    const preferred = -value - 6 * k;
    const topLimit = yTopScreen + 15 * k;
    const bottomLimit = yTopScreen + h * k - 7 * k;
    if (preferred < topLimit) return Math.min(bottomLimit, -value + 15 * k);
    return Math.min(bottomLimit, Math.max(topLimit, preferred));
  };

  const bboxPad = inkWidth * 0.45;
  const contourBox = selectionBBox
    ? { x: selectionBBox.xMin - bboxPad, y: -(selectionBBox.yMax + bboxPad), w: selectionBBox.xMax - selectionBBox.xMin + bboxPad * 2, h: selectionBBox.yMax - selectionBBox.yMin + bboxPad * 2 }
    : null;

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      role="application"
      aria-label={labels.canvasAria}
      style={{ cursor }}
      className="relative h-[clamp(340px,56vh,620px)] w-full touch-none select-none overflow-hidden rounded-[22px] border border-line bg-paper-light/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.6)] focus-visible:ring-2 focus-visible:ring-rust/40 focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
    >
      <svg
        ref={svgRef}
        viewBox={`${x0} ${yTopScreen} ${vbW} ${vbH}`}
        preserveAspectRatio="none"
        className="block h-full w-full touch-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finishPointer(event, false)}
        onPointerCancel={(event) => finishPointer(event, true)}
        aria-hidden
      >
        {/* World layer: font coordinates, y up. */}
        <g transform="scale(1,-1)">
          <rect x={x0} y={worldBottom} width={vbW} height={vbH} fill="#fbf8f1" />
          <rect x={0} y={metrics.descender} width={cellAdvance} height={metrics.ascender - metrics.descender} fill="rgba(243,238,228,0.58)" />
          {gridLines}

          {guides.map((g) => (
            <line key={`guide-${g.value}`} x1={guideX} x2={guideXMax} y1={g.value} y2={g.value} stroke={g.stroke} strokeWidth={g.width} strokeDasharray={g.dash} opacity={g.opacity} vectorEffect="non-scaling-stroke" />
          ))}
          <line x1={0} x2={0} y1={metrics.descender} y2={metrics.ascender} stroke="#1b1a17" strokeWidth={1} strokeDasharray="4 5" opacity={0.3} vectorEffect="non-scaling-stroke" />
          <line x1={cellAdvance / 2} x2={cellAdvance / 2} y1={metrics.descender} y2={metrics.ascender} stroke="#1b1a17" strokeWidth={1} strokeDasharray="2 6" opacity={0.18} vectorEffect="non-scaling-stroke" />
          <line x1={cellAdvance} x2={cellAdvance} y1={metrics.descender} y2={metrics.ascender} stroke="#c9502a" strokeWidth={1.25} strokeDasharray="6 4" opacity={0.7} vectorEffect="non-scaling-stroke" />

          {/* Writing direction cue just below the baseline */}
          {cellAdvance > 260 ? (
            <g stroke={isRtl ? "#c9502a" : "#1f6b58"} strokeWidth={1.2} opacity={0.5} vectorEffect="non-scaling-stroke">
              {isRtl ? (
                <>
                  <line x1={cellAdvance - 34} x2={34} y1={-52} y2={-52} vectorEffect="non-scaling-stroke" />
                  <line x1={46} x2={34} y1={-44} y2={-52} vectorEffect="non-scaling-stroke" />
                  <line x1={46} x2={34} y1={-60} y2={-52} vectorEffect="non-scaling-stroke" />
                </>
              ) : (
                <>
                  <line x1={34} x2={cellAdvance - 34} y1={-52} y2={-52} vectorEffect="non-scaling-stroke" />
                  <line x1={cellAdvance - 46} x2={cellAdvance - 34} y1={-44} y2={-52} vectorEffect="non-scaling-stroke" />
                  <line x1={cellAdvance - 46} x2={cellAdvance - 34} y1={-60} y2={-52} vectorEffect="non-scaling-stroke" />
                </>
              )}
            </g>
          ) : null}

          {polys.length ? <path d={polygonsToSvgPath(polys)} fill="#1b1a17" fillRule="nonzero" /> : null}

          {draft.length ? (
            <polyline points={draft.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#1b1a17" strokeWidth={inkWidth} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />
          ) : null}
        </g>
      </svg>

      {/* Screen-space annotation layer, drawn with SVG overlay in viewBox units. */}
      <svg viewBox={`${x0} ${yTopScreen} ${vbW} ${vbH}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
        {guides.map((g) => (
          <text
            key={`lab-${g.value}`}
            x={x0 + 11 * k}
            y={guideLabelY(g.value)}
            fontSize={10.5 * k}
            fontFamily={'"Manrope Variable", "Vazirmatn Variable", sans-serif'}
            fontWeight={700}
            fill={g.value === 0 ? "#1b1a17" : "#6d6659"}
            opacity={0.9}
          >
            {g.label}
          </text>
        ))}
        {cellAdvance >= x0 - 20 && cellAdvance <= x1 + 20 ? (
          <text
            x={Math.min(cellAdvance + 6 * k, x0 + vbW - 6 * k)}
            y={yTopScreen + h * k - 9 * k}
            fontSize={10 * k}
            textAnchor="end"
            fontFamily={'"Manrope Variable", "Vazirmatn Variable", sans-serif'}
            fontWeight={800}
            fill="#a53e1d"
          >
            {labels.advance} {cellAdvance}
          </text>
        ) : null}

        {selectedPoly ? (
          <path
            d={polygonsToSvgPath([selectedPoly.map(([x, y]) => [x, -y] as [number, number])])}
            fill="rgba(201,80,42,0.2)"
            stroke="#c9502a"
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        ) : null}

        {tool === "select" && !contourEdit && contourBox && glyph && glyph.strokes.length ? (
          <g>
            <rect x={contourBox.x} y={contourBox.y} width={contourBox.w} height={contourBox.h} fill="rgba(201,80,42,0.035)" stroke="#c9502a" strokeWidth={1.2} strokeDasharray="6 4" vectorEffect="non-scaling-stroke" />
            {[
              [contourBox.x, contourBox.y],
              [contourBox.x + contourBox.w, contourBox.y],
              [contourBox.x, contourBox.y + contourBox.h],
              [contourBox.x + contourBox.w, contourBox.y + contourBox.h],
            ].map(([hx, hy], i) => (
              <rect key={i} x={hx - 3.5 * k} y={hy - 3.5 * k} width={7 * k} height={7 * k} fill="#fbf8f1" stroke="#c9502a" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
            ))}
          </g>
        ) : null}
      </svg>

      {!hasInk ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center px-4">
          <span className="animate-fade-in inline-flex items-center gap-2 rounded-full border border-line bg-paper-light/92 px-3.5 py-1.5 text-[11px] font-bold text-ink-soft shadow-sm">
            <Icon name="pen" size={13} className="text-rust" />
            {labels.empty}
          </span>
        </div>
      ) : null}

      <div className="absolute end-3 top-3 z-10 flex items-center gap-1 rounded-full border border-line bg-paper-light/92 p-1 shadow-sm">
        <IconButton icon="zoomIn" label={labels.zoomIn} size="sm" tone="bare" onClick={() => zoomBy(0.82)} />
        <span className="min-w-[3.1rem] px-1 text-center font-mono text-[10px] font-bold text-muted tnum" aria-hidden>
          {Math.round(100 / k)}%
        </span>
        <IconButton icon="zoomOut" label={labels.zoomOut} size="sm" tone="bare" onClick={() => zoomBy(1.22)} />
        <span className="h-5 w-px bg-line" aria-hidden />
        <IconButton icon="fit" label={labels.fit} size="sm" tone="bare" onClick={() => fitRef.current()} />
      </div>

      {isRtl ? (
        <span className="pointer-events-none absolute start-3 top-3 rounded-full border border-rust/20 bg-rust-soft/85 px-2.5 py-1 text-[10px] font-extrabold text-rust-dark">
          {labels.rtlHint}
        </span>
      ) : null}
    </div>
  );
}

