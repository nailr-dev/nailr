# Pin Quiver (`maahir` branch)

## ARCHITECTURE
- `pin.js`: CLI entry point (`pin <file|url|--paste|->`), local authenticated HTTP server (`127.0.0.1:<ephemeral>?t=<token>`), and round lifecycle.
- `lib/`: engine modules, decoupled from `ui.html` so core upgrades cherry-pick cleanly onto `main`.
  - `capture.js`: Playwright snapshot (channel `chrome` -> `msedge` -> `PIN_CHROME_PATH`), in-page `extract()` (boxes with tag/cls/attrs/css/cssHash/component), opt-in lint, `--live` persistent capture, `renderPdf()` (pdf.py).
  - `diff.js`: pure. `roundHash`, `carry`, `pixOf`/`pixChanged`, `buildLedger`/`settleLedger`, `unrequestedChanges`, `anchorOf`, `pinRect`.
  - `format.js`: `formatNotesMd` (<= 1.5 KB per pin), `validateReplies`, `appendDesignRule`.
  - `platform.js`: open URL and read clipboard on macOS, Linux and Windows.
  - `png.js`: pure-Node PNG decode/encode so KEEP pictures are measured in Node, the same way every round.
- Flow: `pin.js` render() -> capture -> `roundHash` + `buildLedger(all rounds, pages, pixAt)` + `unrequestedChanges` -> `/info`. `/save` -> `formatNotesMd` + `pins.json` (schema 2: `boxes`, `pins[].pix/element/id`, `carried` ledger statuses).
- `skins/default.css` and `macros.json`: Phase 2 seams, served by `/skins/:name.css` and `/info.macros`. User copies in `~/.pin-quiver/` win.
- `ui.html`: Single-file vanilla JS review interface (Phase 2 UI/brand overhaul target; tokenized skin seam in `skins/` and `~/.pin-quiver/skins/`).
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

## VERIFY
- `node pin.js --help` -> prints usage and exits 0.
- `node bench/run.js` -> `24 passed, 0 failed, 0 skipped` in under 10 s, exit 0. Needs Chrome or Edge; otherwise set `PIN_CHROME_PATH` (for example Brave: `/Applications/Brave Browser.app/Contents/MacOS/Brave Browser`). Without a browser the 5 browser tests print SKIP loudly.
