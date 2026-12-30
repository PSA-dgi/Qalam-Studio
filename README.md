# Qalam Studio · قلم

**Your handwriting, set in type.** A browser-only, multi-script handwriting-to-font studio with real OpenType shaping. Draw letters with a mouse, finger or stylus, drag them around their cells, preview them in real text, check coverage, and export fonts that install.

[![License: MIT](https://img.shields.io/badge/license-MIT-2f7d5b)](#license)
[![Version](https://img.shields.io/badge/version-1.0.0-c9502a)](CHANGELOG.md)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-1b6b58)](.nvmrc)
[![Browser only](https://img.shields.io/badge/backend-none-3b4a5e)](#privacy-and-persistence)

![Qalam Studio welcome screen](docs/screenshots/welcome.png)

> **Qalam** (قلم) is the Persian, Arabic and Urdu word for *pen*. The studio is local-first by construction: no account, no upload, no server-side font compilation, no database. Everything below happens in your browser tab.

---

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [Supported scripts and shaping](#supported-scripts-and-shaping)
- [Quick start](#quick-start)
- [Using the studio](#using-the-studio)
- [Drag, move and transform glyphs](#drag-move-and-transform-glyphs)
- [Font engineering](#font-engineering)
- [Export files](#export-files)
- [Saving and resuming without a database](#saving-and-resuming-without-a-database)
- [Limitations and assumptions](#limitations-and-assumptions)
- [Architecture](#architecture)
- [Testing](#testing)
- [Accessibility and localisation](#accessibility-and-localisation)
- [Deployment](#deployment)
- [Browser support](#browser-support)
- [License and credits](#license-and-credits)

---

## What it does

- **Draw** each letter on a guided canvas with baseline, x-height, cap-height, ascender and descender guides, an em box matched to the script, a live baseline grid, zoom, pan and RTL direction cues.
- **Capture** with mouse, touch or pressure stylus. Strokes are decimated, smoothed and simplified (Ramer–Douglas–Peucker), kept as editable centerlines, then converted to closed, filled ink ribbons with round caps and optional pressure-varying weight.
- **Select, drag and move** any drawn glyph inside its own cell with the mouse. Advance width and sidebearings are recalculated and the right sidebearing is preserved. Several glyphs can be selected and dragged together in one undoable step; flip, rotate, scale and 10-unit nudges are one click away.
- **Guided capture for complex scripts.** A character map expands every script pack into characters and each required positional form (isolated / initial / medial / final for Persian and Arabic), with per-form status, filters, search by name, character, codepoint or form, and a Unicode composer for any drawable codepoint.
- **Preview** typed text using a real TTF compiled in the tab and loaded with the CSS Font Loading API. The browser's own shaper and BiDi algorithm do the work, so Persian joins, Devanagari clusters, Hebrew niqqud and Thai vowels behave exactly as they will in the installed font. A side-by-side system fallback and per-sample coverage report are included.
- **Validate** before delivery: missing glyphs, partially captured positional forms, empty glyphs, metric problems, open or degenerate contours, intersecting contours, cmap integrity, GSUB/GPOS contract gaps and a real test build.
- **Export** TTF (primary), OTF and WOFF, plus a ZIP kit with `font-face.css`, `README.txt`, `LICENSE.txt`, `metadata.json` and the editable `project.qalam.json`.
- **Work in English or Persian** with full RTL layout, keyboard shortcuts and self-hosted interface fonts.

## Screenshots

| Writing table | Character map |
| --- | --- |
| ![Drawing studio](docs/screenshots/draw-studio.png) | ![Character map](docs/screenshots/character-map.png) |

The captured screenshots live in [`docs/screenshots/`](docs/screenshots). They are produced from the running application, not mocked up.

## Supported scripts and shaping

There are **23 selectable script packs** plus a Unicode composer (24 catalog entries). A pack can list thousands of characters; every character that needs positional forms expands into several glyph slots, and every slot is tracked separately. The live totals are shown in the app; the catalog currently holds more than **6,800 distinct characters** before positional forms (the Latin pack alone tracks 1,065 glyph slots).

| Pack | Catalog coverage | OpenType layout generated | Notes |
| --- | --- | --- | --- |
| **Latin (Extended)** | Basic Latin U+0020–U+007E; Latin-1 Supplement letters, punctuation and currency; Latin Extended-A; Latin Extended-B; Latin Extended Additional (Vietnamese and precomposed letters); General Punctuation; Currency Symbols; Superscripts and Subscripts; Letterlike Symbols; Number Forms | `liga` (fi, fl, ff, ffi, ffl when f/i/l are drawn); `kern` in GPOS **and** legacy `kern` from a curated pair list; `locl` for Romanian | `locl ROM` maps ş ţ to ș ț only when both forms are drawn. Turkish and Serbian are typed with Unicode's own variant letters (ı, İ, љ њ ћ ђ џ); no invented `locl` alternates. |
| **Persian & Arabic** | Arabic letters (U+0621–U+063A, U+0641–U+064A), Persian letters پ چ ژ ک گ ی and Persian digits ۰–۹, Arabic-Indic digits, Arabic punctuation (، ؛ ؟ ٪ …), harakat U+064B–U+065F, U+0670, Quranic marks U+06D6–U+06ED, tatweel U+0640 | `isol`, `init`, `medi`, `fina` single substitutions for every drawn joining form; `rlig` for lam-alef; `calt` registered for `arab`; GPOS `mark` to base for drawn harakat | Joining types are explicit and auditable (`src/lib/unicode.ts`). Right-joining letters (ا آ أ إ د ذ ر ز ژ و ؤ …) receive isolated and final forms only; dual-joining letters receive all four. Spaces, NBSP and ZWNJ/ZWJ are generated as zero- or normal-advance glyphs. |
| **Urdu, Pashto & Arabic Extended** | Urdu retroflex letters, do-chashmi heh, bari yeh; Pashto letters and yeh variants; Arabic Supplement U+0750–U+077F; Arabic Extended-B U+0870–U+08FF; Arabic Extended-A U+08A0–U+08FF | Same engine as Persian/Arabic (`isol`, `init`, `medi`, `fina`, `rlig`, `calt`, GPOS `mark`) | Rare letters outside the right-joining list default to dual-joining. |
| **Cyrillic** | U+0400–U+052F, U+1C80–U+1C8F, U+2DE0–U+2DFF, U+A640–U+A69F (letters and combining marks) | cmap only | Covers Russian, Ukrainian, Belarusian, Bulgarian, Serbian, Macedonian, Kazakh, Kyrgyz, Tajik and Mongolian Cyrillic. |
| **Greek** | Greek and Coptic letters and marks; Greek Extended (polytonic) | cmap only; drawn nonspacing marks take part in the general mark-to-base step if a mark group exists | No Greek ligatures or locale forms are generated. |
| **Hebrew** | U+05D0–U+05EA letters, final letters, punctuation U+05BE–U+05F4; niqqud and cantillation U+0591–U+05C7 | GPOS `mark` to base for drawn niqqud / cantillation marks | Final letters are separate Unicode codepoints with their own glyphs. No mark-to-mark stacking. |
| **Devanagari** | Full block U+0900–U+097F plus Vedic extensions U+1CD0–U+1CFF and Devanagari Extended U+A8E0–U+A8FF | `half` (consonant + virama → synthesized half form); `akhn` for 15 curated common conjuncts; `nukt` for 8 precomposed base+nukta letters; GPOS `mark`; script tags `dev2` and `deva` | Hindi, Marathi, Sanskrit and Nepali. Reph and three-consonant reordering are not synthesized. |
| **Bengali & Assamese** | Full block U+0980–U+09FF | `half`; `akhn` for 10 curated conjuncts; `nukt` for ড় ঢ় য়; GPOS `mark`; `bng2` and `beng` | |
| **Gurmukhi** | Full block U+0A00–U+0A7F | `half`; `nukt` for 6 precomposed letters; GPOS `mark`; `gur2` and `guru` | No curated `akhn` ligatures. |
| **Gujarati** | Full block U+0A80–U+0AFF | `half`; GPOS `mark`; `gjr2` and `gujr` | No `nukt` or curated `akhn`. |
| **Tamil** | Full block U+0B80–U+0BFF | `half`; GPOS `mark`; `taml` | No curated `akhn`; reph does not apply. |
| **Telugu** | Full block U+0C00–U+0C7F | `half`; GPOS `mark`; `tel2` and `telu` | No `nukt` or `akhn`. |
| **Kannada** | Full block U+0C80–U+0CFF | `half`; GPOS `mark`; `knd2` and `knda` | No `nukt` or `akhn`. |
| **Malayalam** | Full block U+0D00–U+0D7F | `half`; GPOS `mark`; `mlm2` and `mlym` | No reph or curated conjunct ligatures. |
| **Thai** | Full block U+0E00–U+0E7F | GPOS `mark` to base for drawn Mn vowels and tone marks; `thai` | No GSUB substitutions; spacing vowels are ordinary glyphs. |
| **Lao** | Full block U+0E80–U+0EFF | GPOS `mark`; `lao` | Optional pack. |
| **Armenian** | Full block U+0530–U+058F | cmap only | Ligature և is its own codepoint U+0587 when drawn. |
| **Georgian** | U+10A0–U+10FF, Mtavruli U+1C90–U+1CBF, Nuskhuri U+2D00–U+2D2F | cmap only | Asomtavruli, Nuskhuri, Mkhedruli and Mtavruli codepoints. |
| **Ethiopic (Amharic)** | U+1200–U+139F, U+2D80–U+2DDF, U+AB00–U+AB2F | cmap only | Each syllable series is a codepoint. |
| **Korean (Hangul)** | Full jamo blocks U+1100–U+11FF, U+3130–U+318F, U+A960–U+A97F, U+D7B0–U+D7FF; **360 frequency-ranked precomposed syllables** | cmap only | No automatic jamo composition; add any other syllable with the composer. |
| **Japanese** | Full Hiragana and Katakana (U+3041–U+30FF, U+31F0–U+31FF); **420 frequency-ranked Kanji**; CJK punctuation and fullwidth forms | cmap only | Add any Kanji with the composer. |
| **Chinese (Mandarin)** | **420 frequency-ranked Hanzi**; CJK punctuation and fullwidth forms | cmap only | Add any Hanzi with the composer. The full CJK blocks are deliberately not listed. |
| **Math, physics & technical** | Greek for math and physics, Arrows (U+2190–21FF, U+2900–297F), Mathematical Operators (U+2200–22FF), Symbols-A/B (U+27C0–27EF, U+2980–29FF), Letterlike Symbols, Number Forms, Superscripts/Subscripts, Miscellaneous Technical | cmap only | Formulas are plain text with real glyphs; no OpenType `MATH` table is generated. |
| **Custom (composer)** | Any drawable Unicode codepoint added individually | Arabic-script additions get joining forms; everything else is a single base glyph | Positional forms follow the joining rules. |

The curated Hangul, Hanzi and Kanji starter sets are generated from word-frequency data with `wordfreq` (see [`scripts/generate-curated.py`](scripts/generate-curated.py)) and committed to [`src/data/curated.ts`](src/data/curated.ts). Official Unicode names for the character map come from the Unicode Character Database via [`scripts/generate-names.ts`](scripts/generate-names.ts).

**Shaping honesty.** `contractForPack` in [`src/lib/layout.ts`](src/lib/layout.ts) lists the GSUB/GPOS features each shaping pack promises. Validate compares the built font's tables against those contracts and reports each missing prerequisite as a warning with an explanation. A script never silently claims a feature that was not built.

## Quick start

Requirements: **Node.js 20 or newer** and npm. No Docker, Python, database or global tooling is needed to run the app or its tests.

```bash
git clone https://github.com/your-username/qalam-studio.git
cd qalam-studio
npm install
npm run dev
```

Open the printed URL (usually <http://localhost:5173>). The first screen lets you create a project or import an existing project JSON.

```bash
npm run build       # production build → dist/index.html (single self-contained file)
npm run preview     # serve the production build
npm test            # unit + HarfBuzz shaping tests
npm run e2e         # browser flow in Chromium (installs nothing; run npx playwright install chromium once)
npm run check       # lint + typecheck + unit/shaping tests + build
```

See [`docs/REPOSITORY.md`](docs/REPOSITORY.md) for repository topics, badges, Pages settings and release steps.

## Using the studio

1. **Create a project.** Give it a family name and style, optionally a version, designer, license and description. Choose any combination of script packs; Recommended, Clear and per-pack character counts are one click away. A metric preset (Latin, Persian/Arabic, Indic/Thai, East Asian, Math) sets units-per-em, ascender, descender, x-height and cap height; presets follow the packs you choose until you override the metric menu.
2. **Character map.** Toggle a set chip to see its characters. Each tile shows a filled preview of your actual ink or a reference glyph, a status label and, for joining letters, per-form buttons (Iso / Ini / Med / Fin) with their own status dots. Search by character (`ب`), name (`ARABIC LETTER BEH`), codepoint (`U+0628`, `0628`) or form. Filter by Missing, Drawn, Review or Complete. **Draw next missing** jumps straight to the next uncaptured slot.
3. **Unicode composer.** Enter a character (`你`) or codepoint (`U+4F60`, `0x4F60`, `0628`) to add it to the capture table. Arabic-script additions are expanded into their required joining forms. Whitespace and controls are not drawable; the engine supplies them.
4. **Draw.** Use **Pen (B)** to draw strokes. Guides show ascender, cap height, x-height, baseline and descender; the shaded rectangle is the glyph cell and the rust dashed line is the advance. Zoom with the on-canvas buttons or **Fit**; hold **Pan (H)** to move the view. Stroke clean-up runs when you lift the pointer.
5. **Refine.** Set **Ink weight** and **Pressure** in the inspector; they apply to every glyph at build time. Use **Erase (E)** to remove strokes under the pointer, or expand **Contours** to select, drag or delete individual strokes. **Undo / Redo** cover drawing, erasing, contour moves, glyph moves and transforms, status changes and advance edits.
6. **Preview.** Compile a preview font automatically after each change and type text in any script. Compare with a system fallback, switch to 24–132 px, load samples from enabled packs, and click any missing-character chip to jump to its capture slot.
7. **Validate.** Review the preflight checks, the built GSUB/GPOS summary and per-script feature table, the missing-glyph report grouped by set and form, and the full findings list.
8. **Export.** Pick the companion formats, build, then download TTF, OTF, WOFF and the ZIP kit. Save the project JSON to resume later.

Keyboard shortcuts (inactive while typing in a field): `B` pen, `V` move, `E` erase, `H` pan, `Ctrl/⌘+Z` undo, `Ctrl/⌘+Shift+Z` or `Ctrl+Y` redo, arrow keys nudge 10 units, `Shift` + arrows nudge 50 units, `Shift` while dragging snaps to 10-unit steps, `Delete/Backspace` deletes the selected contour while editing contours, `Esc` deselects it.

## Drag, move and transform glyphs

This is a first-class part of the editor, not a preview-only trick.

- **Move a whole glyph.** Choose **Move (V)** and drag anywhere inside the dashed rust selection box around the ink. Coordinates are pointer-accurate: 1 px maps to `zoom` font units and nothing is rounded to a grid unless you hold `Shift`.
- **What changes.** Ink translates by `(dx, dy)`. For a glyph with a non-zero advance, the engine computes the old right sidebearing (`advance − oldInkRight`), then sets `advance = round(newInkRight + oldRSB)`. Left sidebearing, ink box and all metrics update live in the inspector. Combining marks keep zero advance.
- **Multi-glyph moves.** Turn on **Select glyphs** in the character map and click tiles (this selects all captured forms of a character), then **Arrange selection**. Drag any cell in the sheet, use its arrow buttons, or focus the sheet and use the arrow keys (10 units; `Shift` + arrows 50). The same delta is applied inside each cell and all changes form a single undo entry. Glyphs with zero advance that are combining marks only translate their ink.
- **Transforms.** Flip horizontal/vertical, rotate in 5° steps and scale 95% / 105%. Transforms pivot on the ink centre; horizontal flips, rotations and horizontal scaling update the advance so the right sidebearing is preserved.
- **Undo/redo.** Every move and transform is a labelled history entry (`Move glyph`, `Nudge glyph`, `Arrange 2 glyphs`, `Transform glyph`, `Flip glyph horizontally`, …). History keeps the last 100 operations and is cleared only when a project is loaded.

## Font engineering

Everything is compiled **in the browser**. There is no server-side build step.

**TrueType (primary, TTF).** `src/lib/ttf.ts` writes simple `glyf` outlines with long `loca` offsets, a two-entry `cmap` (format 4 for BMP and format 12 for the full repertoire), `head`, `hhea`, `hmtx`, `maxp`, `name` (IDs 1–6, 9, 10, 13, 14, 16, 17), `OS/2` (version 4 with Unicode range bits), `post` (version 3.0), and attaches `GSUB`, `GPOS`, `GDEF` and a legacy `kern` table where applicable. `src/lib/sfnt.ts` computes per-table checksums, pads tables to 4 bytes, writes the directory and applies `head.checkSumAdjustment` so the whole-font checksum equals `0xB1B0AFBA`.

**OpenType layout.** `src/lib/layout.ts` serializes GSUB and GPOS binaries directly: ScriptList, FeatureList, LookupList, single and ligature substitutions, pair-adjustment kerning with class 0 values, and mark-to-base attachment with class 0 (above) and class 1 (below) anchors. GDEF assigns glyph classes (base 1, ligature 2, mark 3). Arabic-script text gets a `arab` script record with `FAR `, `URD ` and `PSH ` language systems; Latin gets `latn` and `DFLT`; Indic packs register both their v2 and legacy tags; Hebrew, Thai and Lao get their script tags on the GPOS mark feature.

**Generated glyphs.** Synthetic glyphs appear only when every component exists in your drawings:

- Arabic lam-alef (`rlig_lam_alef_*`) from `lam.init`/`lam.medi` plus `alef.fina` for each drawn alef family member.
- Latin ligatures `liga_fi`, `liga_fl`, `liga_ff`, `liga_ffi`, `liga_ffl`.
- Indic half forms (`half_<pack>_<hex>`) from consonant + virama, curated `akhn_<pack>_<hex>_<hex>` conjuncts from a half form followed by the full second consonant, and `nukt` compositions when base, nukta and the precomposed letter are all drawn.
- Implicit glyphs: `.notdef`, spaces (U+0020, NBSP, figure and other Unicode spaces in enabled packs, U+3000 for CJK) and zero-advance U+200B/U+200C/U+200D.

**OTF (CFF).** `src/lib/fontBuilder.ts` builds an OpenType/CFF font with `opentype.js` 2.0 from the same glyph frame, then injects this project's binary `GSUB`, `GPOS`, `GDEF` and `kern` tables into the SFNT and recomputes checksums (`injectTables`). Glyph order and IDs match the TTF.

**WOFF.** `src/lib/woff.ts` writes a WOFF 1.0 container with per-table zlib compression via `fflate` (a table is stored uncompressed when compression would enlarge it).

**Not emitted.** WOFF 2 (needs a Brotli/WASM pipeline), variable fonts, colour glyph tables, OpenType `MATH`, `ccmp`/`rphf`/`blwf`/`pstf`/`vatu`/`cjct` Indic features, `mkmk`.

## Export files

| File | Contents |
| --- | --- |
| `<Family>-<Style>.ttf` | Primary TrueType font. Download this to install on desktop or use on the web. |
| `<Family>-<Style>.otf` | Optional OpenType/CFF companion with the same shaping tables. |
| `<Family>-<Style>.woff` | Optional WOFF 1.0 web font. |
| `<Family>-<Style>-qalam.zip` | ZIP kit: the fonts above, `font-face.css`, `README.txt` (build summary, per-script coverage, shaping notes, tables, limitations), `LICENSE.txt`, `metadata.json` and `project.qalam.json`. |

`font-face.css` is a ready-to-use `@font-face` block referencing the formats that were built. The ZIP's `README.txt` records the final glyph and cmap counts, GSUB/GPOS features and scripts, synthetic glyph count, kerning-pair count and per-pack coverage. File names are sanitised from your metadata; a fallback stem is used if the family name has no usable characters.

## Saving and resuming without a database

There is **no backend, database, localStorage, sessionStorage, IndexedDB, cookie or service worker cache for user data**. Project state lives in a Zustand store for the lifetime of the tab. To keep work:

1. Click **Save project** (sidebar or Export screen). A `<Family>-<Style>.qalam.json` file is downloaded.
2. Later, open the app and use **Import project** on the welcome screen or **Import** in the sidebar.

The JSON format is self-describing: `app: "qalam-studio"`, `schemaVersion: 1`, `exportedAt`, `project` (metadata, metrics, packs, custom characters, layout options) and `glyphs` (keyed by codepoint and optional form). Import is defensive: the reader in `src/lib/projectIO.ts` verifies the app identifier and schema version, field types, bounds, string lengths, pack names, glyph key ↔ codepoint/form consistency, codepoint validity and drawability, stroke and point limits (with a global budget), advance range, statuses and sources. A malformed or hostile file is rejected with a readable message and nothing is loaded. Closing or reloading the tab without exporting discards the session, by design.

## Limitations and assumptions

The in-app **About** screen states the same limitations per script.

**General**

- **Session memory only.** See above. Export the project JSON before closing or reloading.
- **Only drawn glyphs are exported.** Missing slots are never filled with hidden fallbacks; undrawn characters show `.notdef`. The character map only lists catalogued characters and your composer additions.
- **CJK is curated.** Chinese, Japanese and Korean packs contain a frequency-ranked starter set (420 Hanzi, 420 Kanji, 360 Hangul syllables) plus full Kana, jamo, CJK punctuation and fullwidth forms — never the full Unicode blocks (~20,000+ Han ideographs or ~11,000 Hangul syllables). Add any codepoint with the composer. There is no automatic jamo-to-syllable composition and no ideographic variation sequence support.
- **No WOFF 2.** Use the exported TTF/OTF with any external WOFF 2 packer if you need it.
- **No variable fonts, colour fonts or bitmap glyphs.** Every glyph is a single-colour outline.
- **A browser engine, not a full compiler.** The studio writes valid SFNT containers, validates its own tables and passes HarfBuzz/fontkit shaping and parsing tests, but it is not a replacement for a full FontBakery review of a production family.
- **Licensing is yours.** The license string is written to name IDs 13/14 and `LICENSE.txt`, but the studio gives no legal advice. Use your own drawings, and keep third-party outlines and reserved font names out of projects you redistribute.

**Script-specific shaping**

| Area | What is built | What is not built |
| --- | --- | --- |
| Arabic / Persian / Urdu / Pashto | `isol`, `init`, `medi`, `fina`; `rlig` lam-alef; registered `calt` with zero lookups; GPOS mark-to-base for harakat; ZWNJ/ZWJ zero-width glyphs; tatweel as a drawable glyph | Optional contextual alternates (`calt` has no substitutions); automatic kashida/tatweel insertion; mark-to-mark stacking for sequences such as shadda + fatha; rare Extended-A letters default to dual-joining if not in the right-joining list |
| Latin | `liga` for drawn f/i/l combinations; GPOS + legacy `kern`; `locl ROM` when cedilla and comma-below forms both exist | `locl` for Turkish and Serbian (Unicode variant letters are used as typed); small caps, old-style figures, stylistic sets |
| Devanagari | Half forms (consonant + virama), 15 curated `akhn` conjuncts, 8 `nukt` compositions, GPOS mark-to-base, `dev2`/`deva` | Reph, three-consonant clusters beyond pairwise half forms, pre-base matra reordering, `rphf`/`blwf`/`pstf`/`vatu`/`cjct`, Vedic mark stacking |
| Bengali / Assamese | Half forms, 10 curated `akhn` conjuncts, 3 `nukt` compositions, GPOS mark, `bng2`/`beng` | Reph, other conjuncts outside the curated list, reordered forms |
| Gurmukhi / Gujarati / Tamil / Telugu / Kannada / Malayalam | Half forms, GPOS mark, correct v2 + legacy script tags; `nukt` only where precomposed letters exist (Gurmukhi, 6 letters) | Curated `akhn` ligatures (none), reph for the scripts that use it, Malayalam chillus as reordered forms, reordering features |
| Hebrew | GPOS mark-to-base for niqqud and cantillation marks | Mark-to-mark stacking (dagesh plus a vowel, shin dot plus another point can overlap); cantillation clusters |
| Thai / Lao | GPOS mark-to-base for drawn Mn marks; spacing vowels as ordinary glyphs | `ccmp` and contextual substitutions; some complex vowel/tone combinations rely on browser fallbacks |
| Hangul / Kana / Han | cmap coverage of curated and composed characters | jamo composition, vertical alternates, `vert`/`vrt2` |
| Math and physics | Real glyphs for the catalogued symbols and letters; plain-text formulas | OpenType `MATH` table, automatic fractions, stretchy/stacking operators and radicals |

**Other assumptions**

- The base writing direction of a glyph cell is inferred from the pack (RTL for Arabic-script and Hebrew packs) and only changes guides and hints; it never changes glyph geometry.
- Default advance widths are suggestions based on script and character class; you can always edit them.
- Units per em defaults to 1000 with script-specific presets; 2048 or other sizes are accepted through project JSON.
- Combining marks (Unicode category `Mn`) are expected to have zero advance, and spacing combining marks (category `Mc`, such as Devanagari matras) keep their own advance. Browsers handle contextual mark reordering in complex scripts; the font supplies the glyphs and anchors.

## Architecture

```
index.html                 SEO/meta, root element
src/
  App.tsx                  Welcome ↔ Workspace switch, document language/direction
  components/              Welcome, Sidebar/Workspace, GlyphMap, GlyphCanvas, DrawStudio,
                           Preview, Validate, ExportPanel, About, ui primitives, icons, Toaster
  data/sets.ts             Script packs, sets, Unicode ranges, metric presets, default advances
  data/curated.ts          Generated frequency-ranked starter strings
  data/names.txt           Unicode names for catalogued characters (built into the bundle)
  lib/unicode.ts           Joining types, required forms, mark classes, glyph keys, parsing
  lib/strokes.ts           Stroke clean-up, simplification, ink ribbons, transforms, overlaps
  lib/coverage.ts          Deduplicated slot table and coverage statistics
  lib/frame.ts             Glyph frame: .notdef, user glyphs, implicit space/zero-width glyphs
  lib/layout.ts            Contextual synthesis + binary GSUB/GPOS/GDEF/kern + feature contracts
  lib/ttf.ts               glyf/loca, cmap 4 + 12, head/hhea/hmtx/maxp/name/OS/2/post, kern
  lib/sfnt.ts              Big-endian writer, checksums, SFNT build/parse/table injection
  lib/woff.ts              WOFF 1.0 container (zlib per table)
  lib/fontBuilder.ts       TTF build, optional OTF (CFF) and WOFF, CSS snippet, file names
  lib/validation.ts        Preflight checks and findings
  lib/projectIO.ts         Project JSON schema v1 writer and hardened reader
  lib/exportBundle.ts      ZIP kit (fonts, CSS, README, LICENSE, metadata, project JSON)
  store/studio.ts          In-memory Zustand store: project, glyphs, selection, history
  store/toast.ts           Transient UI notifications
  i18n.ts                  English/Persian inline translation hook
scripts/                   Optional dev tools: engine smoke, table manifest check, generators
tests/unit, tests/shaping, tests/e2e, tests/helpers
docs/                      Screenshots and repository publication metadata
.github/                   CI, Pages deployment, CodeQL, Dependabot, issue and PR templates
```

**Compile pipeline**

```
Project + glyphs
  → createInitialFrame   (.notdef, sorted user glyphs, cmap targets, implicit spaces)
  → buildLayout          (Arabic joins/lam-alef, liga, Indic half/akhn/nukt, kern, mark anchors,
                          binary GSUB/GPOS/GDEF/kern, contract evaluation)
  → buildTtf             (simple glyph encoding, core tables, cmap 4 + 12, SFNT assembly)
  → optional OTF         (opentype.js CFF build → injectTables for GSUB/GPOS/GDEF/kern)
  → optional WOFF        (zlib per table)
  → exportBundle         (ZIP with fonts, CSS, README, LICENSE, metadata, project JSON)
```

**Runtime stack.** React 19, Vite 7 (static single-file build), TypeScript 5.9 (strict), Tailwind CSS 4, Zustand 5, opentype.js 2.0.2, fflate 0.8.4, Fontsource variable fonts (Manrope, Fraunces, Vazirmatn). Tests use Vitest 3, HarfBuzz.js 1.6.4, fontkit 2.0.4 and Playwright 1.55.

**Dependencies and security.** `npm audit --omit=dev` reports zero known vulnerabilities. Runtime dependencies are limited to the packages above. The application makes no network requests at runtime and imports project files as data only (see [`SECURITY.md`](SECURITY.md)).

## Testing

```bash
npm test          # Vitest: 8 files, 72 tests (unit + shaping)
npm run e2e       # Playwright: 1 browser flow in Chromium
npm run check     # lint + typecheck + tests + build
```

**Unit tests**

- `tests/unit/unicode.test.ts` — joining types for Persian/Arabic letters, required forms, mark classification (Arabic, Hebrew, Indic, Thai), drawable codepoint rules, composer parsing, Unicode names.
- `tests/unit/strokes.test.ts` — simplification, smoothing, brush width, ink-ribbon conversion (winding, caps, dots), overlap detection, transforms.
- `tests/unit/coverage.test.ts` — positional-form slots, shared-set merging, status derivation, coverage statistics, Latin and multi-script catalog expectations, composer additions, per-set and per-pack summaries.
- `tests/unit/layout.test.ts` — Latin ligature and kerning generation, skip-when-components-missing behaviour, `locl`; Persian joining forms and lam-alef glyph generation; Indic half forms, `akhn`, `nukt`, mark grouping; GDEF classes; font builder table lengths, checksums, cmap formats and mapping; missing-feature contracts.
- `tests/unit/io.test.ts` — project JSON round-trip and 25 malformed/hostile file cases.
- `tests/unit/store.test.ts` — drawing, single and multi-glyph drag/move with advance recalculation, zero-advance marks, transforms, status changes, contour edits, custom characters, undo/redo ordering and history clearing.
- `tests/unit/export.test.ts` — file naming, attachment sanitisation, ZIP contents and bytes, CSS snippet, metadata, README and license content, format-specific kits.
- `tests/unit/__` helpers in `tests/helpers/fixtures.ts`.

**Shaping tests (`tests/shaping/shaping.test.ts`)** use **HarfBuzz.js** against fonts compiled by the studio:

- Persian: `سلام` → `uni0645.isol | rlig_lam_alef_medi_0627 | uni0633.init`; `سلام دنیا` and `کتابخانه` in right-to-left order with the correct positional forms; harakat receive non-zero mark anchors and zero advance.
- Devanagari: `नमस्ते` → `uni0928 | uni092E | akhn_devanagari_0938_0924 | uni0947`, with the matra repositioned by GPOS.
- Hebrew: `שָׁלוֹם` with niqqud and shin dot positioned above/below the base by GPOS mark-to-base.
- Thai: `สวัสดี` with vowels attached by GPOS.
- Latin: `ffi` and `fl` ligatures plus a kerning pair applied from the generated tables.
- Math: `E = mc²`, `∫₀∞ e^(−x²) dx = √π/2` and `∇·E = ρ/ε₀` shape without `.notdef`; all glyphs come from the exported cmap.

**End-to-end test (`tests/e2e/flow.spec.ts`)** in Chromium at 1440×1000: create a project, draw two strokes with the mouse, verify undo labels, drag the glyph with the Move tool, check the recalculated advance, undo/redo the move, open the live preview (expects a loaded real TTF and full coverage for the sample), build and download the TTF, parse it with fontkit (`sfntVersion 0x00010000`, expected units per em, glyph for U+0021), download the ZIP kit, save the project JSON, reload the page (state is intentionally gone), import the JSON, and confirm the moved glyph, its two contours and its advance survived. The test attaches the exported project JSON to its report.

**Optional developer tools**

```bash
npx tsx scripts/engine-smoke.ts              # compile and shape Latin, Persian and Devanagari fonts
npx tsx scripts/table-check.ts               # manifest and core table sizes/checksums
npm run generate:names -- /path/to/UnicodeData.txt
npm run generate:curated                     # requires Python + wordfreq
```

## Accessibility and localisation

- All controls are native buttons, inputs, selects or switches with accessible names. Tabs in the mobile bar use `role="tab"`/`aria-selected`; the sidebar marks the current page with `aria-current`.
- The canvas is a focusable `role="application"` region with instructions in its label; zoom buttons have text alternatives; the inspector nudge buttons work without a pointer; the Arrange sheet accepts arrow keys. Undo/redo buttons announce the next action in their labels.
- Live regions announce coverage changes, preview status and glyph summaries. Toasts use `role="status"`/`alert`.
- Focus rings are always visible (`:focus-visible`), motion respects `prefers-reduced-motion`, and the skip link reaches the main region.
- Interface languages: **English** and **Persian (فارسی)**. Persian switches the whole document to `dir="rtl"`, uses logical CSS properties throughout and Vazirmatn for UI text. Script samples always set their own `dir="auto"`/`lang="und"` where needed so BiDi text is not forced.
- Body and control contrast aims at WCAG AA. Status is never conveyed by colour alone: labels and icons accompany every coloured chip.

## Deployment

The production build is a **static single file** (`dist/index.html`) with all scripts, styles and interface fonts inlined by `vite-plugin-singlefile`. It can be opened from a file system or hosted on any static host.

**GitHub Pages** — `.github/workflows/deploy-pages.yml` runs tests, builds with `npm run build -- --base=./`, uploads `dist/` and deploys it with `actions/deploy-pages`. The relative base flag keeps the inlined page working under `https://<user>.github.io/<repository>/` without touching `vite.config.ts`. In repository settings choose **Pages → Source: GitHub Actions** and push to `main`. See [`docs/REPOSITORY.md`](docs/REPOSITORY.md) for the one-time checklist.

**CI** — `.github/workflows/ci.yml` runs lint, type-check, unit + shaping tests and the production build on pushes and pull requests, then runs the Playwright flow in Chromium. **CodeQL** analyses JavaScript/TypeScript on pushes, pull requests and a weekly schedule. Dependabot keeps npm and Actions up to date.

## Browser support

Current evergreen browsers: Chrome/Edge 111+, Firefox 115+, Safari 16.4+. The application relies on Pointer Events, the CSS Font Loading API (`FontFace`), `ResizeObserver`, ES2020 modules and Canvas-free SVG rendering. `Intl.Segmenter` is used when available for grapheme segmentation and falls back to code-point iteration. No WebAssembly is loaded at runtime for the application itself.

## License and credits

**Code:** [MIT](LICENSE) © Qalam Studio contributors. Exported fonts consist of the user's own drawings; the license you enter is written into the font's name table and the export kit, but each user is responsible for the licensing of the fonts they produce.

---

**Qalam Studio v1.0.0** · Draw once. Export a real font.
