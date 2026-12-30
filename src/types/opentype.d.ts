declare module "opentype.js" {
  export class Font {
    constructor(options: {
      familyName: string;
      styleName: string;
      unitsPerEm: number;
      ascender: number;
      descender: number;
      glyphs: unknown[];
    });
    toArrayBuffer(): ArrayBuffer;
    glyphs?: { length: number };
  }
  export class Glyph {
    constructor(options: { name: string; unicode?: number; advanceWidth: number; path: unknown });
  }
  export class Path {
    moveTo(x: number, y: number): void;
    lineTo(x: number, y: number): void;
    quadTo?(...args: number[]): void;
    bezierCurveTo?(...args: number[]): void;
    close?: () => void;
    closePath?: () => void;
  }
  const bundled: { Font: typeof Font; Glyph: typeof Glyph; Path: typeof Path };
  export default bundled;
}
