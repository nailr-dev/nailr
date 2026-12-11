# Pin Quiver (`maahir` branch)

## ARCHITECTURE
- `pin.js`: CLI entry point (`pin <file|url|--paste|-|doctor|init|tui>`), local authenticated HTTP server (`127.0.0.1:<ephemeral>?t=<token>`), `--stay`/`--watch` SSE bridge (`GET /events`, `POST /agent`, `POST /context`, `POST /reload`, `POST /prefs`), `0600` `.pins/<name>.bridge.json`, and round lifecycle.
- `lib/`: engine modules, decoupled from `ui.html` so core upgrades cherry-pick cleanly onto `main`.
  - `capture.js`: browser discovery (`PIN_CHROME_PATH` -> Chrome -> Edge -> Brave), warm persistent `createBrowserPool()`, smart `settle()`, in-page `extract()` (boxes with tag/cls/attrs/css/cssHash/component, password input redaction), 10-rule opt-in lint with actionable `fix` text and `lintRules` filtering, `--live` persistent capture, `renderPdf()` (`pdf.py`).
  - `diff.js`: pure. `roundHash`, semantic `carry` (`text -> data-testid -> #id -> aria-label -> fuzzy Jaccard -> tag+cls -> neighbors`), `pixOf`/`pixChanged`, `buildLedger`/`settleLedger` (preserving `keepBroken`), `unrequestedChanges`, `anchorOf`, `pinRect`.
  - `format.js`: `formatNotesMd` (strict `<= 1.5 KB` per pin including `extraTargets`, plus queued context path/notes), `validateReplies`, `appendDesignRule`.
  - `suggest.js`: pure page-aware suggestion engine (broken Keeps, lint clusters, dark-canvas skin tip, CLI workflows).
  - `config.js`: layered `~/.pin-quiver/config.json` + repo `pin.config.json`, `initConfig`, and isolated JS lint plugin runner (untrusted target-dir plugins blocked by default unless `--plugins` is passed).
  - `tui.mjs`: 60fps `@json-render/tui` + Vercel Labs `tui` terminal mission control (`pin tui [file] [--spec]`) and headless test renderer (`renderHeadless`).
  - `platform.js`: open URL and read clipboard on macOS, Linux and Windows.
  - `png.js`: zero-alloc in-place scanline pure-Node PNG decoder/encoder so KEEP pictures are measured in Node with no native packages.
- `skins/`: 4 token-symmetric built-in skins (`default.css` Obsidian, `alabaster.css` Studio Paper, `blueprint.css` Blueprint, `editorial.css` Editorial Vellum) plus `macros.json`. User copies in `~/.pin-quiver/` win; skin and custom `/macros` persist across runs in `~/.pin-quiver/prefs.json` via `POST /prefs`.
- `ui.html`: single-file vanilla JS workbench using 2 bundled variable fonts (`fonts/hubot-sans-latin-var.woff2`, `fonts/geist-mono-latin-var.woff2`, 71 KB total). Consolidated top rail, anchored draggable/resizable popovers, borderless architectural round pins, Shift+Click multi-target pins with CAD leader lines, one-click Check/Drift to Fix pin conversion, full-page optical Wipe + Space Blink + `X` Difference scan, Round History sidebar, live skin-aware 3D Bayer 8x8 Dither Orb in both the top bar (`#top-orb`) and flat hairline-divided waiting card (`#rc-orb`), Shahzad-style S-curve live activity timeline, and 3-tab productive waiting tray (`Next round` / `Save` / `Plug in`). No `?t=` = Demo Mode on Round 2.
- `bench/`: `run.js` (35 deterministic unit/engine/config/plugin/TUI/server tests), `perf.js` (cold vs warm capture, PNG decode, and radar throughput benchmarks), `launch-qa.js` (5-persona automated Playwright QA, WCAG a11y, reduced-motion, XSS/auth/traversal security, and secret preflight).
- `README.md`, `LICENSE` (MIT), `CONTRIBUTING.md`, `.github/workflows/ci.yml`: open-source docs, contributor guide, and CI.

## CONSTRAINTS
- Zero-install target experience: never require edits to the reviewed app's source code.
- Keep engine (`pin.js` + `lib/`) strictly decoupled from `ui.html` so core upgrades cherry-pick cleanly onto `main`.
- Security: HTTP server binds only to `127.0.0.1`, enforces `Host` header + random 128-bit `?t=` token on every route except `/favicon.ico`, `/fonts/*`, and `/skins/*`; bridge file written `0600`; never auto-`require()` JS plugins from an untrusted reviewed target folder; never capture `<input type="password">` values; escape all rendered strings in `ui.html`.
- Never auto-accept `KEEP AS IS` pins based on text alone; always verify visually (`16x16` unmarked `pix` digest) and flag regressions loudly.
- `notes.md` payload stays `<= 1.5 KB` per pin (including multi-target `extraTargets`).
- No native npm packages (no `canvas`, no `sharp`). Pixel work stays in `lib/png.js`.
- All built-in skins in `skins/*.css` must define the exact same CSS custom property token set (enforced by `bench/run.js`).

## DECISIONS
- 2026-12-09 · Gemini 4 Neon + Claude Opus 5.5 · Locked base vision as "The Taste-Compiling Visual Review Loop for AI Agents" on `maahir`.
- 2026-12-09 · Claude Opus 5.5 · Phase 1 engine split into `lib/` with `bench/`, Node-side `16x16` `pix` KEEP verification, and Phase 2 Porch shell + optical wipe.
- 2026-12-11 · Gemini 4 Neon · Rebuilt `ui.html` from first principles with anchored draggable/resizable popovers, consolidated top bar, Hubot Sans + Geist Mono variable fonts (71 KB total, removing 15 unused static fonts), Shift+Click multi-target pins with CAD leader lines, Space Blink Comparator, `X` Difference scan, live `--stay`/`--notify`/`--reload` SSE bridge, skin-aware 3D Bayer 8x8 Dither Orb in both top bar and flat hairline-divided waiting card, S-curve activity timeline, and borderless high-contrast round pins. Rollback: `git revert 6b91443`.
- 2026-12-11 · Gemini 4 Neon · Engine turbo & open-source release: added warm persistent Chromium pool (`4.1x` faster reloads, ~252ms vs 1037ms), smart `settle()`, zero-alloc in-place `lib/png.js` decoder (`2x` faster), semantic `data-testid`/`#id`/`aria-label` pin anchoring, `--watch` auto-reload, `--json`, `pin doctor`, `pin init`, 10-rule lint engine with 1-click Check/Drift to Fix pin conversion, `lib/suggest.js`, layered `pin.config.json` + JS lint plugins (`lib/config.js`), 4 symmetric skins (`default`, `alabaster`, `blueprint`, `editorial`), and 60fps `@json-render/tui` mission control (`lib/tui.mjs`). Rollback: `git revert ea71019..ba2b908`.
- 2026-12-11 · Gemini 4 Neon + Claude Fable 5.2 · Added `bench/perf.js` and 5-persona automated `bench/launch-qa.js` (catching a real mobile `P`-key short-sheet bug). Ran independent Claude Fable 5.2 adversarial review and resolved all 13 findings: synced `package.json`/`package-lock.json` for `npm ci`, fixed atomic write-then-rename `--watch` via parent-dir watch + dirty retry, enforced 1.5 KB cap on heavy `extraTargets` pins, persisted skin/macros/queued context server-side via `/prefs` and `.context.md`, switched `--stay` `again` to `--reload`, blocked untrusted target-dir plugin auto-loading, fixed TUI `-20` timestamp filter and `keepBroken` display, routed `--json` banners to stderr, hardened `0600` bridge file and password input redaction. Rollback: `git revert f12ed9f..3ada87f`.
- 2026-12-11 · Claude Opus 5.5 · Verified the overnight work by re-running every check (npm ci dry run, 35/35 tests, 7/7 QA, doctor) and checking all 13 review fixes in the code. Added the `.claude/skills/pin-launch-check` skill (light, no subagents) so release checks run on the Claude side, never on Neon. The Neon quota guard lives outside this repo in `~/.gemini/config/hooks/neon-budget.py`. Rollback: `git revert HEAD`.

## VERIFY
- `npm ci --dry-run` -> exits 0 (lockfile in sync).
- `node pin.js doctor --json` -> exits 0 with browser, 4 skins, and TUI status.
- `npm test` (`node bench/run.js`) -> `35 passed, 0 failed, 0 skipped` in ~5.5s, exit 0.
- `npm run perf` (`node bench/perf.js`) -> prints cold vs warm capture, PNG decode, `pixOf`, and 200-box radar timings.
- `npm run qa` (`node bench/launch-qa.js`) -> `7/7 passed, 0 failed` (5 personas + reduced-motion + secret preflight).
- `ui.html` opened from disk (no `?t=`) -> Demo Mode on Round 2 with zero console errors.
