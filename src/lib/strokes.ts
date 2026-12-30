import type { BBox, Point, Poly, Stroke } from "../types";

let strokeSeq = 0;

export function newStrokeId(): string {
  strokeSeq += 1;
  return `s${Date.now().toString(36)}${strokeSeq.toString(36)}`;
}

export function cloneStrokes(strokes: Stroke[]): Stroke[] {
  return strokes.map((s) => ({ id: s.id, points: s.points.map((p) => ({ ...p })) }));
}

export function translatePoint(p: Point, dx: number, dy: number): Point {
  return { ...p, x: p.x + dx, y: p.y + dy };
}

export function translateStrokes(strokes: Stroke[], dx: number, dy: number): Stroke[] {
  return strokes.map((s) => ({ ...s, points: s.points.map((p) => translatePoint(p, dx, dy)) }));
}

export function bboxOfPoints(points: Point[]): BBox | null {
  if (!points.length) return null;
  let xMin = Infinity;
  let yMin = Infinity;
  let xMax = -Infinity;
  let yMax = -Infinity;
  for (const p of points) {
    if (p.x < xMin) xMin = p.x;
    if (p.y < yMin) yMin = p.y;
    if (p.x > xMax) xMax = p.x;
    if (p.y > yMax) yMax = p.y;
  }
  return { xMin, yMin, xMax, yMax };
}

export function bboxOfStrokes(strokes: Stroke[]): BBox | null {
  return bboxOfPoints(strokes.flatMap((s) => s.points));
}

export function bboxOfPolygons(polys: Poly[]): BBox | null {
  const pts = polys.flat().map(([x, y]) => ({ x, y }));
  return bboxOfPoints(pts);
}

export function unionBBox(a: BBox | null, b: BBox | null): BBox | null {
  if (!a) return b;
  if (!b) return a;
  return {
    xMin: Math.min(a.xMin, b.xMin),
    yMin: Math.min(a.yMin, b.yMin),
    xMax: Math.max(a.xMax, b.xMax),
    yMax: Math.max(a.yMax, b.yMax),
  };
}

export function padBBox(b: BBox | null, pad: number): BBox | null {
  if (!b) return null;
  return { xMin: b.xMin - pad, yMin: b.yMin - pad, xMax: b.xMax + pad, yMax: b.yMax + pad };
}

export function pointDistance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Distance from a point to a segment, in font units. */
export function pointToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function distanceToStroke(px: number, py: number, stroke: Stroke): number {
  const pts = stroke.points;
  if (!pts.length) return Infinity;
  if (pts.length === 1) return Math.hypot(px - pts[0].x, py - pts[0].y);
  let min = Infinity;
  for (let i = 1; i < pts.length; i += 1) {
    const d = pointToSegment(px, py, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y);
    if (d < min) min = d;
  }
  return min;
}

/** Reduce visual noise without moving corners noticeably. */
export function smoothPoints(points: Point[], strength = 0.35): Point[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));
  const out: Point[] = [{ ...points[0] }];
  for (let i = 1; i < points.length - 1; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const c = points[i + 1];
    const w = Math.min(0.5, Math.max(0, strength));
    out.push({
      x: b.x * (1 - w) + ((a.x + c.x) / 2) * w,
      y: b.y * (1 - w) + ((a.y + c.y) / 2) * w,
      p: b.p !== undefined ? b.p * (1 - w) + (((a.p ?? b.p) + (c.p ?? b.p)) / 2) * w : undefined,
    });
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

/** Ramer–Douglas–Peucker simplification; pressure is carried from the retained sample. */
export function simplifyPoints(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2 || epsilon <= 0) return points.map((p) => ({ ...p }));
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let maxDist = 0;
    let index = -1;
    const a = points[first];
    const b = points[last];
    for (let i = first + 1; i < last; i += 1) {
      const d = pointToSegment(points[i].x, points[i].y, a.x, a.y, b.x, b.y);
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (maxDist > epsilon && index !== -1) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Drop samples that are closer than `minDistance` while preserving the final point. */
export function decimatePoints(points: Point[], minDistance: number): Point[] {
  if (points.length <= 2) return points;
  const out: Point[] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    if (pointDistance(points[i], out[out.length - 1]) >= minDistance) out.push(points[i]);
  }
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** Finish a freehand stroke: decimate, smooth, simplify. */
export function finishStroke(points: Point[], minDistance = 6, smooth = true, epsilon = 2.2): Point[] {
  const decimated = decimatePoints(points, minDistance);
  const smoothed = smooth ? smoothPoints(decimated, 0.4) : decimated.map((p) => ({ ...p }));
  return simplifyPoints(smoothed, epsilon);
}

export function brushHalfWidth(baseWidth: number, p: number | undefined, pressureEnabled: boolean): number {
  const pressure = p === undefined ? 0.5 : Math.max(0, Math.min(1, p));
  const factor = pressureEnabled ? 0.62 + 0.76 * pressure : 1;
  return Math.max(2, (baseWidth * factor) / 2);
}

export function signedArea(poly: Poly): number {
  let area = 0;
  for (let i = 0; i < poly.length; i += 1) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    area += x1 * y2 - x2 * y1;
  }
  return area / 2;
}

/** TrueType outer contours use clockwise winding in a y-up coordinate system. */
export function ensureClockwise(poly: Poly): Poly {
  return signedArea(poly) > 0 ? ([...poly].reverse() as Poly) : poly;
}

function dedupe(points: Point[], epsilon = 0.5): Point[] {
  if (!points.length) return [];
  const out: Point[] = [{ ...points[0] }];
  for (let i = 1; i < points.length; i += 1) {
    if (pointDistance(points[i], out[out.length - 1]) > epsilon) out.push({ ...points[i] });
  }
  return out;
}

/**
 * Convert a pressured centerline into one closed clockwise "ink ribbon" polygon.
 * Round caps are approximated with a six-segment arc at each end.
 */
export function strokeToPolygon(stroke: Stroke, baseWidth: number, pressureEnabled: boolean): Poly | null {
  const pts = dedupe(stroke.points, 0.75);
  if (!pts.length) return null;
  if (pts.length === 1) {
    const r = brushHalfWidth(baseWidth, pts[0].p, pressureEnabled);
    const poly: Poly = [];
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      poly.push([pts[0].x + Math.cos(a) * r, pts[0].y + Math.sin(a) * r]);
    }
    return ensureClockwise(poly);
  }

  const left: [number, number][] = [];
  const right: [number, number][] = [];
  const normals: [number, number][] = [];
  const radii: number[] = [];

  for (let i = 0; i < pts.length; i += 1) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    tx /= len;
    ty /= len;
    const nx = -ty;
    const ny = tx;
    const r = brushHalfWidth(baseWidth, pts[i].p, pressureEnabled);
    normals.push([nx, ny]);
    radii.push(r);
    left.push([pts[i].x + nx * r, pts[i].y + ny * r]);
    right.push([pts[i].x - nx * r, pts[i].y - ny * r]);
  }

  const capSegments = 6;
  const poly: Poly = [];
  // Left side forward
  for (const p of left) poly.push(p);

  // End cap: from left normal around the tip to right normal.
  {
    const i = pts.length - 1;
    const [nx, ny] = normals[i];
    const t: [number, number] = [-ny, nx]; // direction of travel
    const r = radii[i];
    const start = Math.atan2(ny, nx); // angle of left normal
    for (let s = 1; s < capSegments; s += 1) {
      const a = start - (s / capSegments) * Math.PI; // rotate clockwise through the tip
      poly.push([pts[i].x + Math.cos(a) * r, pts[i].y + Math.sin(a) * r]);
    }
    void t;
  }

  // Right side backward
  for (let i = right.length - 1; i >= 0; i -= 1) poly.push(right[i]);

  // Start cap: from right normal around the tail back to left normal.
  {
    const [nx, ny] = normals[0];
    const r = radii[0];
    const start = Math.atan2(-ny, -nx);
    for (let s = 1; s < capSegments; s += 1) {
      const a = start - (s / capSegments) * Math.PI;
      poly.push([pts[0].x + Math.cos(a) * r, pts[0].y + Math.sin(a) * r]);
    }
  }

  return ensureClockwise(poly);
}

export function strokesToPolygons(strokes: Stroke[], baseWidth: number, pressureEnabled: boolean): Poly[] {
  const out: Poly[] = [];
  for (const s of strokes) {
    const poly = strokeToPolygon(s, baseWidth, pressureEnabled);
    if (poly && poly.length >= 3) out.push(poly);
  }
  return out;
}

/** Transform polygons around a pivot. Rotation is in degrees, counter-clockwise in y-up space. */
export function transformPolygons(
  polys: Poly[],
  opts: { dx?: number; dy?: number; sx?: number; sy?: number; rotate?: number; pivotX?: number; pivotY?: number },
): Poly[] {
  const dx = opts.dx ?? 0;
  const dy = opts.dy ?? 0;
  const sx = opts.sx ?? 1;
  const sy = opts.sy ?? 1;
  const rot = ((opts.rotate ?? 0) * Math.PI) / 180;
  const px = opts.pivotX ?? 0;
  const py = opts.pivotY ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return polys.map((poly) =>
    poly.map(([x, y]) => {
      const lx = (x - px) * sx;
      const ly = (y - py) * sy;
      return [px + lx * cos - ly * sin + dx, py + lx * sin + ly * cos + dy] as [number, number];
    }),
  );
}

/** Transform strokes around a pivot; used by the editor's scale / rotate / flip operations. */
export function transformStrokes(
  strokes: Stroke[],
  opts: { dx?: number; dy?: number; sx?: number; sy?: number; rotate?: number; pivotX?: number; pivotY?: number },
): Stroke[] {
  const dx = opts.dx ?? 0;
  const dy = opts.dy ?? 0;
  const sx = opts.sx ?? 1;
  const sy = opts.sy ?? 1;
  const rot = ((opts.rotate ?? 0) * Math.PI) / 180;
  const px = opts.pivotX ?? 0;
  const py = opts.pivotY ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return strokes.map((s) => ({
    ...s,
    points: s.points.map((p) => {
      const lx = (p.x - px) * sx;
      const ly = (p.y - py) * sy;
      return { ...p, x: px + lx * cos - ly * sin + dx, y: py + lx * sin + ly * cos + dy };
    }),
  }));
}

export function transformPoint(
  p: [number, number],
  opts: { dx?: number; dy?: number; sx?: number; sy?: number; rotate?: number; pivotX?: number; pivotY?: number },
): [number, number] {
  const dx = opts.dx ?? 0;
  const dy = opts.dy ?? 0;
  const sx = opts.sx ?? 1;
  const sy = opts.sy ?? 1;
  const rot = ((opts.rotate ?? 0) * Math.PI) / 180;
  const px = opts.pivotX ?? 0;
  const py = opts.pivotY ?? 0;
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const lx = (p[0] - px) * sx;
  const ly = (p[1] - py) * sy;
  return [px + lx * cos - ly * sin + dx, py + lx * sin + ly * cos + dy];
}

export function polygonsToSvgPath(polys: Poly[]): string {
  return polys
    .map((poly) => {
      if (!poly.length) return "";
      const [first, ...rest] = poly;
      return `M${first[0].toFixed(2)} ${first[1].toFixed(2)}${rest
        .map(([x, y]) => `L${x.toFixed(2)} ${y.toFixed(2)}`)
        .join("")}Z`;
    })
    .join("");
}

export function pathsEqual(a: Poly[], b: Poly[], tolerance = 0.01): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].length !== b[i].length) return false;
    for (let j = 0; j < a[i].length; j += 1) {
      if (Math.abs(a[i][j][0] - b[i][j][0]) > tolerance || Math.abs(a[i][j][1] - b[i][j][1]) > tolerance) {
        return false;
      }
    }
  }
  return true;
}

function segmentsIntersect(
  a: [number, number],
  b: [number, number],
  c: [number, number],
  d: [number, number],
): boolean {
  const orient = (p: [number, number], q: [number, number], r: [number, number]) =>
    (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  const eps = 1e-7;
  if (((o1 > eps && o2 < -eps) || (o1 < -eps && o2 > eps)) && ((o3 > eps && o4 < -eps) || (o3 < -eps && o4 > eps))) {
    return true;
  }
  const onSeg = (p: [number, number], q: [number, number], r: [number, number]) =>
    Math.min(p[0], r[0]) - eps <= q[0] &&
    q[0] <= Math.max(p[0], r[0]) + eps &&
    Math.min(p[1], r[1]) - eps <= q[1] &&
    q[1] <= Math.max(p[1], r[1]) + eps;
  return (
    (Math.abs(o1) <= eps && onSeg(a, c, b)) ||
    (Math.abs(o2) <= eps && onSeg(a, d, b)) ||
    (Math.abs(o3) <= eps && onSeg(c, a, d)) ||
    (Math.abs(o4) <= eps && onSeg(c, b, d))
  );
}

export function pointInPolygon(x: number, y: number, poly: Poly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function bboxesOverlap(a: BBox, b: BBox, tolerance = 1): boolean {
  return a.xMin <= b.xMax - tolerance && b.xMin <= a.xMax - tolerance && a.yMin <= b.yMax - tolerance && b.yMin <= a.yMax - tolerance;
}

/** Geometric overlap test for contour warnings. Touching bounding boxes are not enough. */
export function polygonsOverlap(a: Poly, b: Poly): boolean {
  if (a.length < 3 || b.length < 3) return false;
  const ba = bboxOfPolygons([a]);
  const bb = bboxOfPolygons([b]);
  if (!ba || !bb || !bboxesOverlap(ba, bb, 4)) return false;
  for (let i = 0; i < a.length; i += 1) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j += 1) {
      if (segmentsIntersect(a1, a2, b[j], b[(j + 1) % b.length])) return true;
    }
  }
  return pointInPolygon(a[0][0], a[0][1], b) || pointInPolygon(b[0][0], b[0][1], a);
}

/** Checks whether a polygon is explicitly closed; polygons are always closed rings, raw rings may be open. */
export function isClosedRing(poly: Poly, tolerance = 0.5): boolean {
  if (poly.length < 3) return false;
  const first = poly[0];
  const last = poly[poly.length - 1];
  return Math.hypot(first[0] - last[0], first[1] - last[1]) <= tolerance;
}

export function polygonHasSelfIntersection(poly: Poly): boolean {
  const n = poly.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a1 = poly[i];
    const a2 = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j += 1) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsIntersect(a1, a2, poly[j], poly[(j + 1) % n])) return true;
    }
  }
  return false;
}
