# Pin Quiver (`maahir` branch)

## ARCHITECTURE
- `pin.js`: CLI entry point (`pin <file|url|--paste|->`), local authenticated HTTP server (`127.0.0.1:<ephemeral>?t=<token>`), and round lifecycle.
- `lib/` (Phase 1 target): Pure engine modules (`capture.js`, `diff.js`, `format.js`, `platform.js`) decoupled from `ui.html` so core engine upgrades can be cherry-picked cleanly onto `main`.
- `ui.html`: Single-file vanilla JS review interface (Phase 2 UI/brand overhaul target; tokenized skin seam in `skins/` and `~/.pin-quiver/skins/`).
- `pdf.py`: Optional `pypdfium2` PDF renderer (fast path when `.venv` exists; Phase 1 adds zero-Python `pdfjs-dist` fallback inside Playwright Chrome).
- `bench/`: Fast zero-LLM deterministic test harness for round hashing, `carry()`, visual `KEEP` invariants, and unrequested-change radar.
- `RESEARCH.md` & `BUILD-BRIEF.md`: Locked product research dossier and v1/v2 technical architecture.

## CONSTRAINTS
- Zero-install target experience: never require edits to the reviewed app's source code.
- Keep engine (`pin.js` + `lib/`) strictly decoupled from `ui.html` so Julian can cherry-pick core upgrades onto `main`.
- Security: HTTP server binds only to `127.0.0.1`, enforces `Host` header + random 128-bit `?t=` token on every route except `/favicon.ico`, `/fonts/*`, and `/skins/*`.
- Never auto-accept `KEEP AS IS` pins based on text alone; always verify visually (`16×16` unmarked `pix` digest) and flag regressions loudly.
- `notes.md` payload stays <= 1.5 KB per pin.
- No MCP server, no live DOM overlay/extension, no heavy React sourcemap introspection in v1.

## DECISIONS
- 2026-12-09 · Gemini 4 Neon + Claude Opus 5.5 · Locked base vision as "The Taste-Compiling Visual Review Loop for AI Agents" on the `maahir` branch. Split v1 Core Moat (engine correctness, searchable CSS/attrs + 10-line passive component hints, `16×16` `pix` visual `KEEP` invariants, unrequested-change radar, optical Round-2 wipe, zero-API Taste Compiler to `DESIGN.md`, `/` critique macros, opt-in `--lint`, `--live` persistent Chrome capture, reference image paste) from v2 Important Roadmap (Community Taste Packs, Live Agent Bridge, Companion/iOS).

## VERIFY
- `node pin.js --help` -> prints usage and exits 0.
- `node bench/run.js` (once Phase 1A lands) -> all deterministic engine tests pass (exit 0).
