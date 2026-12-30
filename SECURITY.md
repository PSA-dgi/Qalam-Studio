# Security Policy

Qalam Studio is a static, client-side application: it has no backend, no database, no accounts and no server-side font rendering. The main security surface is therefore the browser itself and the untrusted project files a user may choose to open.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | ✅        |
| < 1.0   | ❌        |

## Reporting a vulnerability

Please **do not open a public issue** for a suspected vulnerability. Use GitHub's private vulnerability reporting on this repository (Security → Report a vulnerability) or contact a maintainer privately. Include:

- a description of the issue and its impact,
- the browser, version and operating system you used,
- a minimal project JSON or steps that reproduce it,
- any suggested mitigation.

You should receive an initial response within a few working days. We will coordinate disclosure and credit reporters who wish to be named.

## Threat model and hardening

- **Project import is treated as hostile input.** `src/lib/projectIO.ts` parses JSON with strict shape checks: app identifier, schema version, field types, bounded numbers, string length limits, glyph key ↔ codepoint/form consistency, allowed forms and statuses, drawable-codepoint rules, per-glyph stroke/point limits and a global point budget. Invalid files are rejected with a readable error and nothing is loaded.
- **No network access at runtime.** The application makes no fetch/XHR/WebSocket calls. Fonts, CSS, JavaScript and Unicode data are bundled at build time; the only runtime-generated URLs are short-lived `blob:` URLs for downloads.
- **No implicit persistence.** Project data is held in memory only. There is no `localStorage`, `sessionStorage`, `IndexedDB`, cookie or service-worker cache for user content. Saving and resuming is an explicit download/upload of a project JSON file.
- **No dynamic code execution.** Imported files are data; they are never evaluated. Glyph names and metadata are escaped by React and length-limited before they are written into font tables or file names.
- **Downloads are generated locally.** Font files and ZIP archives are produced in memory with fixed file names derived from sanitised metadata. No user-provided path is used for writing files.
- **Dependencies.** Runtime dependencies are deliberately small (`react`, `react-dom`, `zustand`, `opentype.js`, `fflate` and self-hosted Fontsource packages). `npm audit --omit=dev` is expected to report no known vulnerabilities. Dependabot is recommended for keeping this current.

## Out of scope

- Content or licensing of fonts a user chooses to export.
- Risks introduced by browser extensions or by modified local builds.
- Denial of service through extremely large but valid project files on low-memory devices (documented limits apply; the glyph and point caps bound the work).

## Release checklist

1. `npm ci`
2. `npm run lint && npm run typecheck`
3. `npm test` (unit + shaping)
4. `npm run e2e` (Chromium)
5. `npm run build`
6. `npm audit --omit=dev`
7. Confirm no secrets, personal data or unlicensed assets were added.
