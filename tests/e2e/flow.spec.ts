import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import * as fontkit from "fontkit";

/**
 * Acceptance flow: create → draw → drag/move → live preview → export TTF/ZIP → save project JSON → reload → import.
 * Runs against the real Vite dev server; all font generation happens inside Chromium.
 */
test("draw, drag, preview, export and resume a font", async ({ page }, testInfo) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Your handwriting/ })).toBeVisible();

  // ---- 1. Create a project with a single Latin pack ----
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await page.getByRole("button", { name: /Latin \(Extended\)/ }).click();
  await page.getByRole("button", { name: /Create project/ }).click();
  await expect(page.getByRole("heading", { name: "Character map", exact: true })).toBeVisible();
  const nav = page.locator("aside nav");

  // ---- 2. Open the first missing glyph and draw two strokes with the mouse ----
  await page.getByRole("button", { name: "Draw next missing" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Base glyph");
  await expect(page.getByText("EXCLAMATION MARK").first()).toBeVisible();
  const canvas = page.getByRole("application");
  await expect(canvas).toBeVisible();
  const box = (await canvas.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  const stroke = async (points: Array<[number, number]>): Promise<void> => {
    await page.mouse.move(points[0][0], points[0][1]);
    await page.mouse.down();
    for (const [x, y] of points.slice(1)) await page.mouse.move(x, y, { steps: 8 });
    await page.mouse.up();
  };

  const undo = page.locator('button[aria-label^="Undo"]');
  await stroke([[cx - 130, cy - 120], [cx - 150, cy + 30], [cx - 80, cy + 100], [cx + 60, cy + 90]]);
  await expect(undo).toHaveAttribute("aria-label", /Draw glyph/);
  await stroke([[cx + 50, cy - 80], [cx + 100, cy + 20], [cx + 140, cy + 80]]);
  await expect(undo).toHaveAttribute("aria-label", /Add stroke/);
  await expect(page.getByText("Drawn", { exact: true }).first()).toBeVisible();

  const advanceInput = page.getByLabel("Advance width", { exact: true });
  const advanceBefore = Number(await advanceInput.inputValue());
  expect(advanceBefore).toBe(600);

  // ---- 3. Select the Move tool and drag the glyph inside its cell ----
  await page.getByRole("group", { name: "Drawing tools" }).getByRole("button", { name: "Move" }).click();
  await page.mouse.move(cx - 20, cy + 10);
  await page.mouse.down();
  await page.mouse.move(cx + 60, cy - 30, { steps: 12 });
  await page.mouse.up();
  await expect(undo).toHaveAttribute("aria-label", /Move glyph/);
  const advanceAfter = Number(await advanceInput.inputValue());
  expect(advanceAfter).toBeGreaterThan(advanceBefore);

  // Undo once and redo once: the drag is a single, reversible operation.
  await page.getByRole("button", { name: /^Undo/ }).first().click();
  await expect(advanceInput).toHaveValue(String(advanceBefore));
  await page.getByRole("button", { name: /^Redo/ }).first().click();
  await expect(advanceInput).toHaveValue(String(advanceAfter));

  // ---- 4. Live preview: real TTF is loaded by the browser ----
  await nav.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(page.getByText(/Real TTF loaded/)).toBeVisible({ timeout: 25_000 });
  await page.locator("#preview-text").fill("!");
  await expect(page.getByText(/Every character in this sample is covered/)).toBeVisible();

  // ---- 5. Export: build and download a real TTF, then the ZIP kit ----
  await nav.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("button", { name: /Build real font files/ }).click();
  await expect(page.getByText("Build complete")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/GSUB|GPOS/).first()).toBeVisible();

  const [ttfDownload] = await Promise.all([page.waitForEvent("download"), page.locator('button:has-text("Download TTF")').click()]);
  expect(ttfDownload.suggestedFilename()).toBe("My-Hand-Regular.ttf");
  const ttfPath = await ttfDownload.path();
  const ttf = readFileSync(ttfPath!);
  expect(ttf.readUInt32BE(0)).toBe(0x00010000); // real TrueType sfnt version
  const parsed: any = fontkit.create(ttf);
  expect(parsed.numGlyphs).toBeGreaterThan(5);
  expect(parsed.unitsPerEm).toBe(1000);
  expect(parsed.hasGlyphForCodePoint(0x21)).toBe(true);

  const [zipDownload] = await Promise.all([page.waitForEvent("download"), page.locator('button:has-text("Download ZIP kit")').click()]);
  expect(zipDownload.suggestedFilename()).toBe("My-Hand-Regular-qalam.zip");
  const zipBytes = readFileSync((await zipDownload.path())!);
  expect(zipBytes.subarray(0, 2).toString("utf8")).toBe("PK");
  expect(zipBytes.length).toBeGreaterThan(2000);

  // ---- 6. Save the project JSON, reload (state is memory-only) and import it again ----
  const [jsonDownload] = await Promise.all([page.waitForEvent("download"), page.locator("aside").getByRole("button", { name: "Save project", exact: true }).click()]);
  expect(jsonDownload.suggestedFilename()).toBe("My-Hand-Regular.qalam.json");
  const jsonText = readFileSync((await jsonDownload.path())!, "utf8");
  const projectFile = JSON.parse(jsonText);
  expect(projectFile.app).toBe("qalam-studio");
  expect(projectFile.glyphs["0021"].strokes).toHaveLength(2);
  await testInfo.attach("project.qalam.json", { body: Buffer.from(jsonText), contentType: "application/json" });

  await page.reload();
  await expect(page.getByRole("heading", { name: /Your handwriting/ })).toBeVisible();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "resume.qalam.json", mimeType: "application/json", buffer: Buffer.from(jsonText, "utf8") });
  await expect(page.getByRole("heading", { name: "Character map", exact: true })).toBeVisible();
  await expect(page.locator("aside").getByText("My Hand").first()).toBeVisible();
  await expect(page.locator("aside").getByText("1 / 1,065 slots")).toBeVisible();

  // The imported “!” tile is captured: open it from the character map and confirm
  // the moved glyph, its two strokes and its recalculated advance survived the round trip.
  await expect(page.getByText("Drawn", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Draw EXCLAMATION MARK (U+0021)", exact: true }).click();
  await expect(page.getByText("EXCLAMATION MARK").first()).toBeVisible();
  expect(Number(await page.getByLabel("Advance width", { exact: true }).inputValue())).toBe(advanceAfter);
  await expect(page.getByText("2 contours").first()).toBeVisible();
});
