# Changelog

All notable changes to Qalam Studio are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] — 2026-01-15

### Added

- **Studio core.** Project creation (family name, style, version, designer, license, description), script-pack selection, vertical-metrics presets, in-memory Zustand store with full undo/redo, and project JSON export/import (schema v1, strictly validated).
- **Drawing.** Mouse, touch and pressure-stylus capture; coalesced pointer events; decimation, smoothing and Ramer–Douglas–Puche reduction; erase; contour list with per-contour delete; pressure-aware ribbon weight; closed outline generation with round caps.
- **Drag and transforms.** Select a glyph and drag it inside its cell with the mouse; advance width and sidebearings are recalculated while the right sidebearing is preserved. Multi-glyph selection and one-step group moves in the Arrange sheet, plus nudge, flip, rotate and scale operations, all undoable.
- **Character capture table.** Searchable and filterable character map (name, character, codepoint, positional form), per-set progress chips, Arabic positional-form buttons, selection mode, Unicode composer for any drawable codepoint, and lazy page expansion for large sets.
- **Script catalog.** Latin (Basic, Latin-1, Extended-A/B, Extended Additional, typographic punctuation, currency, super/subscripts), Cyrillic, Greek and polytonic Greek, Persian/Arabic family (core letters, harakat, Persian and Arabic-Indic digits), Urdu, Pashto and Arabic Supplement/Extended-A/B, Hebrew with niqqud, Devanagari with Vedic extensions, Bengali/Assamese, Gurmukhi, Gujarati, Tamil, Telugu, Kannada, Malayalam, Thai, Lao, Armenian, Georgian, Ethiopic, Hangul jamo and 360 frequency-ranked syllables, Hiragana, Katakana, 420 Kanji, 420 Hanzi, CJK punctuation, and a math/physics pack.
- **Font engineering.** Browser-side TrueType writer (`glyf`/`loca`, cmap formats 4 and 12, `head`, `hhea`, `hmtx`, `maxp`, `name`, `OS/2`, `post`, `GDEF`, `kern`), binary OpenType Layout serializer for GSUB and GPOS, context-sensitive glyph generation, and CFF-based OTF and WOFF 1.0 companions.
- **Shaping.** Arabic/Persian `isol`/`init`/`medi`/`fina`, lam-alef `rlig`, registered `calt`, GPOS mark-to-base for harakat; Latin `liga` (fi, fl, ff, ffi, ffl), `kern` (GPOS + legacy) and Romanian `locl`; Indic half forms, curated akhn conjuncts, nukt composition and mark positioning for all eight Indic packs; GPOS mark-to-base for Hebrew, Thai and Lao; explicit per-script feature contracts surfaced in Validate.
- **Preview.** Live, debounced in-tab compile to a real TTF loaded with the CSS Font Loading API; typed test text with directions, size control, side-by-side system fallback, sample chips, formula samples, and missing-character chips that open the matching capture slot.
- **Validation.** Missing glyphs, partial positional forms, empty glyphs, invalid metrics, open/degenerate contours, overlapping contours, cmap integrity, GSUB/GPOS contract gaps, build errors and coverage summary.
- **Export.** TTF (primary), OTF and WOFF downloads, plus a ZIP kit containing the fonts, `font-face.css`, `README.txt`, `LICENSE.txt`, `metadata.json` and the editable project JSON.
- **Interface.** English and Persian UI with full RTL support, self-hosted Manrope/Fraunces/Vazirmatn, responsive layouts, keyboard-operable controls, ARIA labelling, reduced-motion support and a skip link.
- **Testing and tooling.** 72 unit and shaping tests (Vitest; HarfBuzz.js shaping for Persian, Devanagari, Hebrew, Thai, Latin and formulas), a Chromium end-to-end flow (Playwright), ESLint/Prettier/EditorConfig, Node version pinning, and GitHub Actions CI, Pages deployment and CodeQL workflows.

### Known limitations

See the “Limitations” section of the README and the in-app About screen. Chinese/Japanese/Korean coverage is a curated frequency-ranked starter set plus composer additions, not the full Unicode blocks. WOFF 2 is not generated in-browser. Indic shaping is implemented at the level of half forms, curated akhn ligatures and nukta composition; reph and certain reordered or multi-consonant clusters are not synthesized. No OpenType MATH table is generated; formulas are plain text with real glyphs.

[1.0.0]: https://github.com/your-username/qalam-studio/releases/tag/v1.0.0
