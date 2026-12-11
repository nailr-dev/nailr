# Changelog

## 0.2.0 (11 December 2026)

### Added
- `--stay` live bridge: one tab survives Send. Agents push progress with `--notify` (phase, file diffs, suggestions) and load the next round in place with `--reload`.
- `--watch`: re-captures and reloads the open tab when the file changes on disk, including atomic write-then-rename saves.
- Warm browser pool and smart settle. A warm reload takes about 260 ms against about 970 ms cold.
- 10-rule lint (`--lint`) with fix text. One click turns a Check or a Drift into a pre-filled Fix pin.
- Page-aware suggestions in the waiting tray, and `suggest` in `replies.json`.
- Semantic pin anchoring: text, `data-testid`, `#id`, `aria-label`, fuzzy match, tag and class, neighbours.
- Shift+Click multi-target pins, kept under 1.5 KB per pin in `notes.md`.
- `pin.config.json` with JS lint plugins. Plugins from a reviewed folder load only with `--plugins`.
- 4 skins: Obsidian, Studio Paper, Blueprint, Editorial Vellum. Skin, macros and queued context persist across runs.
- `pin doctor`, `pin init`, `--json`, and `pin tui` terminal mission control.
- Agent skills: `pin-review-loop` and `pin-launch-check`.
- Tests: 35 unit and server tests, `npm run perf`, and a 7-check `npm run qa`.

### Security
- Bridge file written `0600`. Password field values are never captured. Agent file diff counts are coerced to numbers before rendering.

### Requires
- Node 24 or later, and Chrome, Edge or Brave.
