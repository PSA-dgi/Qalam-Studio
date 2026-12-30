# Publishing this repository on GitHub

Everything needed for a public repository is present. This file collects the metadata and one-time settings that live outside the source tree. Replace `your-username` with your GitHub account or organisation when publishing; no source file needs to change.

## Suggested repository name

`qalam-studio`

## Suggested description (About field)

> Browser-only handwriting-to-font studio for Persian, Arabic, Latin, Cyrillic, Greek, Hebrew, eight Indic scripts, Thai, Lao, Armenian, Georgian, Ethiopic, Korean, Japanese, Chinese and math notation. Draw, drag, preview, validate and export real TTF/OTF/WOFF — no server, no database.

## Topics

`handwriting` · `fonts` · `font-editor` · `opentype` · `truetype` · `gsub` · `gpos` · `shaping` · `persian` · `farsi` · `arabic` · `indic` · `devanagari` · `right-to-left` · `text-rendering` · `browser-only` · `client-side` · `react` · `vite` · `typescript` · `tailwindcss` · `canvas` · `unicode` · `mathematics`

## Website

Set the Pages URL after the first successful `Deploy to GitHub Pages` run, e.g.
`https://your-username.github.io/qalam-studio/`.


## One-time GitHub settings

1. **Push the repository** and confirm the default branch is `main`.
2. **Actions → General → Workflow permissions:** keep the default read-only token; the workflows declare the permissions they need (`pages: write`, `id-token: write`, `security-events: write`).
3. **Settings → Pages → Build and deployment:** choose **GitHub Actions** as the source. The `deploy-pages.yml` workflow then publishes `dist/`.
4. **Security → Code security and analysis:** enable private vulnerability reporting, Dependabot alerts and Dependabot security updates. CodeQL runs through `.github/workflows/codeql.yml`.
5. **Settings → General → Features:** enable Discussions if you keep the contact link in `.github/ISSUE_TEMPLATE/config.yml`; otherwise remove that entry.
6. **Branch protection (recommended for `main`):** require a pull request, require status checks `Lint, type-check, test and build` and `Browser flow (Chromium)`, and block force pushes.

## Deployment notes

- The production build is a single, self-contained `dist/index.html` (Vite + `vite-plugin-singlefile`). All JavaScript, CSS and interface fonts are inlined.
- `vite.config.ts` deliberately keeps the default base. The Pages workflow runs `npm run build -- --base=./`, which makes the inlined page work under any repository sub-path. If you prefer configuring the base in Vite, add `base: "/qalam-studio/"` to `vite.config.ts` for a project page, or `base: "/"` for a user/organisation page; the CLI flag in the workflow already covers both.
- Fonts, icons or document assets are not fetched at runtime, so the deployed page works without a backend and can be opened offline once loaded.
- The Pages workflow runs the unit and shaping tests before building. The CI workflow additionally runs the Playwright flow with Chromium.

## Release checklist

1. Update the version in `package.json`, `src/components/About.tsx` (`VERSION`) and `CHANGELOG.md`.
2. Run `npm ci && npm run check && npm run e2e`.
3. Tag the release (`v1.0.0`) and create a GitHub Release from the tag, using the changelog entry as the body.
4. Verify the Pages deployment and the Download buttons in a Chromium-based browser and in Firefox/Safari if available.

## What is intentionally not stored here

- No API keys, tokens, `.env` files or analytics identifiers.
- No user projects. Sample projects are produced locally in tests and never committed; `*.qalam.json` is ignored by git.
- No unlicensed fonts. Interface fonts come from Fontsource packages under the SIL Open Font License 1.1; Unicode names are derived from the Unicode Character Database.
