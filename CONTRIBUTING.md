# Contributing to Pin Quiver

Thanks for helping make visual review loops faster and sharper for humans and coding agents.

## Architecture at a glance

- `pin.js`: CLI, local authenticated HTTP server (`127.0.0.1` + random 128-bit `?t=` token), `--stay`/`--watch` SSE bridge, and subcommands (`doctor`, `init`, `tui`).
- `lib/`: Core engine modules, strictly decoupled from `ui.html`:
  - `capture.js`: Browser discovery, warm browser pool, DOM extraction, 10-rule lint engine, `--live` capture.
  - `diff.js`: Pure round hashing, semantic pin anchoring (`carry`), `16x16` visual `KEEP` checks, ledger settlement, and drift radar.
  - `png.js`: Pure-Node 8-bit PNG decoder/encoder (no native deps).
  - `format.js`: `notes.md` formatter (`<= 1.5 KB` per pin), reply validator, `DESIGN.md` rule writer.
  - `suggest.js`: Pure page-aware suggestion engine.
  - `config.js`: Layered `pin.config.json` loader and safe custom JS plugin runner.
  - `tui.mjs`: 60fps `@json-render/tui` terminal mission control.
- `skins/`: Token-symmetric CSS themes (`default`, `alabaster`, `blueprint`, `editorial`).
- `ui.html`: Single-file vanilla JS workbench (no build step, works on `file://` in Demo Mode).

## Guardrails

1. **Keep `lib/` decoupled from `ui.html`.** Engine changes should work independently and carry unit tests in `bench/run.js`.
2. **Zero native npm dependencies.** Keep pixel work in pure Node (`lib/png.js`).
3. **Token symmetry across skins.** If you add a CSS variable to one skin in `skins/`, add it to all built-in skins (enforced by `bench/run.js`).
4. **Local-only security.** Never bind outside `127.0.0.1`, never skip the `Host` header or `?t=` token check on dynamic routes, and escape all rendered strings in `ui.html`.

## Running checks before opening a PR

```bash
npm test
npm run qa
```
