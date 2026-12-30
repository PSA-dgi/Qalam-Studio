import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { buildCssSnippet, buildFont, fileStemFor } from "../../src/lib/fontBuilder";
import { makeExportZip } from "../../src/lib/exportBundle";
import { postScriptName, sanitizeVersion } from "../../src/lib/ttf";
import { baseProject, addChars } from "../helpers/fixtures";
import type { GlyphData } from "../../src/types";

describe("export kit and file naming", () => {
  const glyphs: Record<string, GlyphData> = {};
  addChars(glyphs, "Abcdefinofl", 520);
  const project = baseProject(["latin"], {
    meta: { familyName: "Studio Hand", styleName: "Regular", version: "1.4", designer: "A. Tester", license: "SIL Open Font License 1.1", description: "Export fixture" },
  });
  const result = buildFont(project, glyphs, { ttf: true, otf: true, woff: true });

  it("sanitises file stems, PostScript names and versions", () => {
    expect(fileStemFor(project)).toBe("Studio-Hand-Regular");
    expect(fileStemFor({ ...project, meta: { ...project.meta, familyName: "دست‌خط من", styleName: "Bold Italic" } })).toMatch(/^[\p{L}\p{N}._-]+$/u);
    expect(fileStemFor({ ...project, meta: { ...project.meta, familyName: "  !!!  ", styleName: "  " } })).toBe("QalamHand-Regular");
    expect(postScriptName("Studio Hand", "Regular")).toBe("StudioHand-Regular");
    expect(postScriptName("123 Family", "Bold")).toBe("Q123Family-Bold");
    expect(postScriptName("Studio Hand", "Regular").length).toBeLessThanOrEqual(63);
    expect(sanitizeVersion("v1.2.3-beta")).toBe("1.2.3");
    expect(sanitizeVersion("2")).toBe("2.0");
    expect(sanitizeVersion("nonsense")).toBe("1.0");
  });

  it("builds a ZIP with fonts, CSS, README, license, metadata and the editable project", () => {
    const zip = makeExportZip(project, glyphs, result);
    expect(zip.zipName).toBe("Studio-Hand-Regular-qalam.zip");
    const entries = unzipSync(zip.bytes);
    const names = Object.keys(entries).sort();
    expect(names).toEqual(["LICENSE.txt", "README.txt", "Studio-Hand-Regular.otf", "Studio-Hand-Regular.ttf", "Studio-Hand-Regular.woff", "font-face.css", "metadata.json", "project.qalam.json"]);
    expect(names).toEqual(zip.files);
    expect(Buffer.from(entries["Studio-Hand-Regular.ttf"]).equals(Buffer.from(result.ttf))).toBe(true);
    expect(Buffer.from(entries["Studio-Hand-Regular.otf"]).equals(Buffer.from(result.otf!))).toBe(true);
    expect(Buffer.from(entries["Studio-Hand-Regular.woff"]).equals(Buffer.from(result.woff!))).toBe(true);

    const readme = strFromU8(entries["README.txt"]);
    expect(readme).toContain("Studio Hand Regular — Version 1.4");
    expect(readme).toContain("GSUB features");
    expect(readme).toContain("GPOS features");
    expect(readme).toContain("liga");
    expect(readme).toContain("LIMITATIONS");
    expect(readme).toContain("lib 1".replace("lib 1", "liga (fi, fl, ff, ffi, ffl)"));
    const css = strFromU8(entries["font-face.css"]);
    expect(css).toBe(buildCssSnippet(project, result));
    expect(css).toContain('@font-face');
    expect(css).toContain('font-family: "Studio Hand"');
    expect(css).toContain('format("woff")');
    expect(css).toContain('format("truetype")');
    expect(css).toContain('format("opentype")');
    const metadata = JSON.parse(strFromU8(entries["metadata.json"]));
    expect(metadata.family).toBe("Studio Hand");
    expect(metadata.version).toBe("1.4");
    expect(metadata.formats).toEqual(["TTF", "OTF", "WOFF"]);
    expect(metadata.features.gsub).toContain("liga");
    expect(metadata.features.gpos).toContain("kern");
    expect(metadata.glyphCount).toBe(result.glyphCount);
    const license = strFromU8(entries["LICENSE.txt"]);
    expect(license).toContain("SIL Open Font License 1.1");
    expect(license).toContain("A. Tester");
    const projectFile = JSON.parse(strFromU8(entries["project.qalam.json"]));
    expect(projectFile.app).toBe("qalam-studio");
    expect(Object.keys(projectFile.glyphs).length).toBe(Object.keys(glyphs).length);
  });

  it("adapts the kit to the selected formats", () => {
    const ttfOnly = buildFont(project, glyphs, { ttf: true });
    const zip = makeExportZip(project, glyphs, ttfOnly);
    const names = Object.keys(unzipSync(zip.bytes));
    expect(names).toContain("Studio-Hand-Regular.ttf");
    expect(names).not.toContain("Studio-Hand-Regular.otf");
    expect(names).not.toContain("Studio-Hand-Regular.woff");
    expect(buildCssSnippet(project, ttfOnly)).not.toContain('format("woff")');
  });
});
