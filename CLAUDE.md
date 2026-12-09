# Pin Quiver (`maahir` branch)

## ARCHITECTURE
- `pin.js`: CLI entry point (`pin <file|url|--paste|->`), local authenticated HTTP server (`127.0.0.1:<ephemeral>?t=<token>`), and round lifecycle.
- `lib/`: engine modules, decoupled from `ui.html` so core upgrades cherry-pick cleanly onto `main`.
  - `capture.js`: Playwright snapshot (channel `chrome` -> `msedge` -> `PIN_CHROME_PATH`), in-page `extract()` (boxes with tag/cls/attrs/css/cssHash/component), opt-in lint, `--live` persistent capture, `renderPdf()` (pdf.py).
  - `diff.js`: pure. `roundHash`, `carry`, `pixOf`/`pixChanged`, `buildLedger`/`settleLedger`, `unrequestedChanges`, `anchorOf`, `pinRect`.
  - `format.js`: `formatNotesMd` (<= 1.5 KB per pin), `validateReplies`, `appendDesignRule`.
  - `platform.js`: open URL and read clipboard on macOS, Linux and Windows.
  - `png.js`: pure-Node PNG decode/encode so KEEP pictures are measured in Node, the same way every round.
- Flow: `pin.js` render() -> capture -> `roundHash` + `buildLedger(all rounds, pages, pixAt)` + `unrequestedChanges` -> `/info` (incl. `hasOldPages`). `/save` -> `formatNotesMd` + `pins.json` (schema 2: `boxes`, `pins[].pix/element/id`, `carried` ledger statuses) + unmarked `page-N.png` for next round's wipe, served by `GET /old-page/:i` (falls back to `marked-page-N.png`).
- `skins/default.css` (Porch Ink & Sage) and `skins/alabaster.css` (Apple Alabaster), plus `macros.json`: served by `/skins/:name.css` and `/info.macros`. User copies in `~/.pin-quiver/` win. Every skin sets the same token names (`--desk --paper --recess --raised --ink* --fix --ask --keep --alarm --glass`).
- `ui.html`: single-file vanilla JS. Sage desk, paper window, 44px top bar (Radar · Lint · Wipe · Skin · zoom), left-margin quiver (`1 Fix 2 Explain 3 Keep`, Notes count, round stamp grid; folds into the rule at <= 960px), 38px bottom drafting rule (hover readout `tag · W×H`, Send), strands from each pin to its row while the Notes list is open, slide-over inspector (dotted Round timeline, inline before/after, `/` composer, ref paste), full-page vellum wipe (`--f` on `#paper`), proof slip on Send. No `?t=` = Demo Mode (canvas-drawn specimen, no network). Fonts: Inter 400/500/600 + IBM Plex Mono 400/500 in `fonts/` (OFL, from Fontsource), loaded by relative URL so file:// works.
- `pdf.py`: Optional `pypdfium2` PDF renderer (fast path when `.venv` exists; Phase 1 adds zero-Python `pdfjs-dist` fallback inside Playwright Chrome).
- `bench/run.js` + `bench/fixtures/`: zero-LLM deterministic tests (unit tests for `lib/`, Playwright capture smoke tests, a two-round `pin.js` server test).
- `RESEARCH.md` & `BUILD-BRIEF.md`: Locked product research dossier and v1/v2 technical architecture.

## CONSTRAINTS
- Before UI work, read `design/thesis.md`, `design/refs.md`, and `design/bans.md` (Apple × SANROK Porch light-table system).
- Zero-install target experience: never require edits to the reviewed app's source code.
- Keep engine (`pin.js` + `lib/`) strictly decoupled from `ui.html` so Julian can cherry-pick core upgrades onto `main`.
- Security: HTTP server binds only to `127.0.0.1`, enforces `Host` header + random 128-bit `?t=` token on every route except `/favicon.ico`, `/fonts/*`, and `/skins/*`.
- Never auto-accept `KEEP AS IS` pins based on text alone; always verify visually (`16×16` unmarked `pix` digest) and flag regressions loudly.
- `notes.md` payload stays <= 1.5 KB per pin.
- No MCP server, no live DOM overlay/extension, no heavy React sourcemap introspection in v1.
- No native npm packages (no `canvas`, no `sharp`). Pixel work stays in `lib/png.js`.

## DECISIONS
- 2026-12-09 · Gemini 4 Neon + Claude Opus 5.5 · Locked base vision as "The Taste-Compiling Visual Review Loop for AI Agents" on the `maahir` branch. Split v1 Core Moat (engine correctness, searchable CSS/attrs + 10-line passive component hints, `16×16` `pix` visual `KEEP` invariants, unrequested-change radar, optical Round-2 wipe, zero-API Taste Compiler to `DESIGN.md`, `/` critique macros, opt-in `--lint`, `--live` persistent Chrome capture, reference image paste) from v2 Important Roadmap (Community Taste Packs, Live Agent Bridge, Companion/iOS).

- 2026-12-09 · Claude Opus 5.5 · Phase 1 engine split into `lib/` with `bench/`. KEEP pictures (`pix`) are computed in Node from the unmarked page PNG on both rounds, not sent by `ui.html`, so both sides use one method (a canvas vs Node mismatch would raise false KEEP alarms). Ledger items are renumbered 1..k for the UI; last round's own pins come first so their numbers still match `replies.json`. Rollback: `git revert` the Phase 1 commit; pins.json v1 files still load in either version.

- 2026-12-09 · Claude Opus 5.5 · Phase 2 UI: Option A shell (sage desk, dock, slide-over) blended with Option C's dotted Round timeline. Full-page wipe overlays last round's unmarked page per sheet with one CSS number `--f` (registered via `@property`) so drag, W and the edge tab share one state and the line never drifts from the clip. New-round pins are filled kind dots; last-round pins are hollow ink rings, a broken Keep a clay ring, so the only alarm colour stays on regressions. All font faces preload at start because a `--wait` send exits the server before the proof slip renders. Rollback: `git revert` the Phase 2 commit; pins.json is unchanged (only an extra `page-N.png` per round).

- 2026-12-09 · Claude Opus 5.5 · Culture polish: took only two mechanisms from `taste/the-culture`, never its black ground or dot tiles. (1) A 1px leader in the note's ink runs from the selected dot to a target ring on the inspector's hairline. It is measured from layout, not the transformed rect, so a glide in flight cannot throw it off. It is hidden during a glide, Wipe, the proof slip, or on a phone. (2) Square word fills (`.wd`) for kind and settled or broken states only. Pending states stay plain, so the fills do not become pill spam. Ochre fills are deepened 25% toward ink for 4.5:1. A broken Keep uses terracotta, as briefed. The ░▒▓█ dither decode runs on the status line, a new pin's header and the proof slip, 14ms a letter, capped at 280ms. Reduced motion skips it. Rollback: `git revert` this commit; ui.html only.

- 2026-12-09 · Claude Opus 5.5 · Sharp geometry pass: every edge in the shell is square-cut (window, sheet, dock, buttons, composer, wipe, receipt). Controls and labels speak IBM Plex Mono caps; notes and replies stay in Inter. Pins are square stamps `01 02 03`: a kind fill this round, a ruled paper tag last round, a double-ruled terracotta block for a broken Keep. Selection is a square frame, never a scale. The leader is 1.25px and runs square (step into the gutter, up or down, level into the ring) so it stays off the words; a diagonal slashed through headings. The inspector head reads `03 · BUTTON` from the ledger's `element.tag`. With the list open, a dashed peek links the hovered pin and its row; in pin mode it would only retrace the main leader, so it is off there. Rollback: `git revert` this commit; ui.html only.

- 2026-12-09 · Claude Opus 5.5 · Killed the floating dock. Controls now sit in the frame, not on the page: a bare-word quiver in the left margin (no box; the active word gets a tight accent fill and a 20px ink tick toward the sheet) and a flush 38px drafting rule along the bottom edge with static ruler ticks, a mono readout and the one Send block. The page keeps a 160px left margin above 960px so the inspector glide never pushes it under the quiver; the inspector stops at the rule so Send never hides. With the Notes list open, cubic strands (1.1px at .28, full ink on hover) run from each visible pin to a ring beside its row; single-pin focus keeps only the straight leader. Buttons move from square-cut to 4px corners at Maahir's call; word fills stay square. `/info` page boxes gain a 5th field, the element tag, for the readout (additive; old readers ignore it). Rollback: `git revert` this commit.

## VERIFY
- `node pin.js --help` -> prints usage and exits 0.
- `node bench/run.js` -> `24 passed, 0 failed, 0 skipped` in under 10 s, exit 0. Needs Chrome or Edge; otherwise set `PIN_CHROME_PATH` (for example Brave: `/Applications/Brave Browser.app/Contents/MacOS/Brave Browser`). Without a browser the 5 browser tests print SKIP loudly.
- `ui.html` opened from disk (no `?t=`) -> Demo Mode on Round 2 with zero console errors; W pulls Round 1 over the page.
