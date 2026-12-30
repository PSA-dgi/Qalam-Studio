import { describe, expect, it } from "vitest";
import {
  bboxOfPolygons,
  bboxOfStrokes,
  brushHalfWidth,
  ensureClockwise,
  isClosedRing,
  pointToSegment,
  polygonsOverlap,
  polygonHasSelfIntersection,
  signedArea,
  simplifyPoints,
  smoothPoints,
  strokeToPolygon,
  strokesToPolygons,
  transformPolygons,
  transformStrokes,
  translateStrokes,
} from "../../src/lib/strokes";
import type { Stroke } from "../../src/types";

const line: Stroke = { id: "l", points: Array.from({ length: 21 }, (_, i) => ({ x: i * 20, y: i % 3 === 0 ? 0 : 8, p: 0.5 })) };

describe("stroke geometry", () => {
  it("decimates, smooths and simplifies without inventing corners", () => {
    const straight = Array.from({ length: 50 }, (_, i) => ({ x: i * 5, y: 0 }));
    expect(simplifyPoints(straight, 1).length).toBe(2);
    const smoothed = smoothPoints(line.points, 0.4);
    expect(smoothed.length).toBe(line.points.length);
    expect(smoothed[0]).toEqual(line.points[0]);
  });

  it("computes point-to-segment distance", () => {
    expect(pointToSegment(5, 5, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(pointToSegment(-3, 0, 0, 0, 10, 0)).toBeCloseTo(3);
    expect(pointToSegment(5, 0, 0, 0, 10, 0)).toBe(0);
  });

  it("applies pressure to brush width but never collapses", () => {
    expect(brushHalfWidth(46, 0.5, false)).toBe(23);
    expect(brushHalfWidth(46, 1, true)).toBeGreaterThan(brushHalfWidth(46, 0, true));
    expect(brushHalfWidth(4, 0, true)).toBeGreaterThanOrEqual(2);
  });

  it("converts centerline strokes into closed clockwise polygons", () => {
    const poly = strokeToPolygon(line, 46, false)!;
    expect(poly.length).toBeGreaterThan(40);
    expect(isClosedRing(poly, 0.001)).toBe(false); // rings are implicitly closed (first point not repeated)
    expect(signedArea(poly)).toBeLessThan(0); // clockwise in y-up coordinates
    expect(signedArea(ensureClockwise([...poly].reverse()))).toBeLessThan(0);
    const bbox = bboxOfPolygons([poly])!;
    expect(bbox.xMin).toBeLessThanOrEqual(-22);
    expect(bbox.xMax).toBeGreaterThanOrEqual(400 + 22);
    expect(bbox.yMin).toBeLessThanOrEqual(-23);
    expect(bbox.yMax).toBeGreaterThanOrEqual(23);
  });

  it("creates a filled ring for a single-point dot", () => {
    const dot = strokeToPolygon({ id: "d", points: [{ x: 10, y: 20, p: 0.5 }] }, 46, false)!;
    expect(dot).toHaveLength(12);
    expect(Math.abs(signedArea(dot))).toBeGreaterThan(100);
  });

  it("detects overlapping ink ribbons but not touching ones", () => {
    const a = strokeToPolygon({ id: "a", points: [{ x: 0, y: 0 }, { x: 200, y: 0 }] }, 40, false)!;
    const crossing = strokeToPolygon({ id: "b", points: [{ x: 100, y: -100 }, { x: 100, y: 100 }] }, 40, false)!;
    const apart = strokeToPolygon({ id: "c", points: [{ x: 0, y: 200 }, { x: 200, y: 200 }] }, 40, false)!;
    expect(polygonsOverlap(a, crossing)).toBe(true);
    expect(polygonsOverlap(a, apart)).toBe(false);
    void polygonHasSelfIntersection;
  });

  it("translates, scales and rotates strokes consistently", () => {
    const box: Stroke = { id: "b", points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }] };
    const moved = translateStrokes([box], 25, -10);
    expect(bboxOfStrokes(moved)).toEqual({ xMin: 25, yMin: -10, xMax: 125, yMax: 40 });
    const scaled = transformStrokes([box], { sx: 2, sy: 2, pivotX: 50, pivotY: 25 });
    expect(bboxOfStrokes(scaled)).toEqual({ xMin: -50, yMin: -25, xMax: 150, yMax: 75 });
    const rotated = transformStrokes([box], { rotate: 180, pivotX: 50, pivotY: 25 });
    const rb = bboxOfStrokes(rotated)!;
    expect(rb.xMin).toBeCloseTo(0, 6);
    expect(rb.yMin).toBeCloseTo(0, 6);
    expect(rb.xMax).toBeCloseTo(100, 6);
    const polys = transformPolygons([[[0, 0], [10, 0], [10, 10]]], { dx: 5, dy: 5 });
    expect(polys[0][0]).toEqual([5, 5]);
    const strokes = strokesToPolygons([box], 20, false);
    expect(strokes).toHaveLength(1);
  });
});
