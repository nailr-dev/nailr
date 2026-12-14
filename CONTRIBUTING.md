# Contributing to Nailr

Thanks for helping make visual review loops faster and sharper for humans and coding agents.

## Architecture at a glance

- `pin.js`: CLI, local authenticated HTTP server (`127.0.0.1` + random 128-bit `?t=` token), `--stay`/`--watch` SSE bridge, and subcommands (`doctor`, `init`, `tui`, `mcp`).
- `lib/`: Core engine modules, strictly decoupled from `ui.html`:
  - `capture.js`: Browser discovery, warm browser pool, DOM extraction, 10-rule lint engine, `--live` capture.
  - `diff.js`: Pure round hashing, semantic pin anchoring (`carry`), `16x16` visual `KEEP` checks, ledger settlement, and drift radar.
  - `png.js`: Pure-Node 8-bit PNG decoder/encoder (no native deps).
  - `format.js`: `notes.md` formatter (`<= 1.5 KB` per pin), reply validator, `DESIGN.md` rule writer.
  - `suggest.js`: Pure page-aware suggestion engine.
  - `config.js`: Layered `nailr.config.json` loader and safe custom JS plugin runner.
  - `paths.js`: Where files live (`~/.nailr`, `.nailr/`, `nailr.config.json`), with the old Pin Quiver names read when they are the only ones.
  - `facts.js`: Pure measured changes per pin and checks of the agent's before -> after claims.
  - `share.js`: Pure builder for the offline review file.
  - `agent.js`: The fixed allowlist of coding agents Nailr can start on Send.
  - `mcp.js`: `nailr mcp`, a zero-dependency MCP server for coding agents.
  - `mark.js`: The mark, from one vector geometry (`node brand/build.js` writes the brand files).
  - `platform.js`: Open a URL and read the clipboard on macOS, Linux and Windows.
  - `tui.mjs`: 60fps `@json-render/tui` terminal mission control.
- `skins/`: Token-symmetric CSS themes (`default`, `alabaster`).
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
npm run motion
```
