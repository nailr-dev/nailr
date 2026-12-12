# Changelog

## 0.3.0 (12 December 2026)

### Added
- Agent panel (click the companion or press `G`): harness, model and effort for Claude, Codex and Gemini, and a `Start the agent on Send` switch. The switch is off by default and needs `--stay`.
- Rules editor on the `- ` lines of `DESIGN.md` in the folder where `pin` runs. `notes.md` tells the agent to read that file.
- `pin --ask`: the agent asks a question in the tab and gets the answer back. An open question comes back after a tab reload.
- Accept pass (`Shift+A`): one click accepts only the pins that measured as FIXED, ANSWERED or HELD.
- Share (`E`): one static review file with each round's picture, pins, notes, replies and results. Pictures are WebP, about 5x smaller than PNG.
- Three motion moments on one pixel layer: Send, the working card, and the round landing with measured result badges.
- Multi-target cables: a 6px orange strip per target, each on its own port on the note card. A hovered note lights its spots.
- `npm run motion`: 11 browser checks for the motion moments, the spacing scale and the panels. CI runs it.

### Changed
- Every gap in the UI and the review file is on one spacing scale (4, 6, 8, 12, 16, 24px). Separators are 2px squares.
- The companion is a dithered creature that leans toward the cursor and reacts to new pins.
- Two badges on one element read in order.

### Fixed
- A capture that never answers now fails after 60s with the stage it stopped in (`PIN_CAPTURE_MS` sets the limit). Before, `pin` could hang.
- Closing one of two open tabs no longer stops `pin`.
- The saved skin applies on every run.
- A slow reply to an earlier agent-settings save no longer undoes a newer change.
- Sent pins no longer come back as a draft in the next round.

### Security
- The started agent runs only fixed commands. Paths in its prompt are quoted, and a `pin.js` path with a space or a shell character runs through a safe wrapper.
- The review file has a CSP that forbids every network request, and escapes every string.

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
- 2 skins: Obsidian and Studio Paper. Skin, macros and queued context persist across runs.
- `pin doctor`, `pin init`, `--json`, and `pin tui` terminal mission control.
- Agent skills: `pin-review-loop` and `pin-launch-check`.
- Tests: 35 unit and server tests, `npm run perf`, and a 7-check `npm run qa`.

### Security
- Bridge file written `0600`. Password field values are never captured. Agent file diff counts are coerced to numbers before rendering.

### Requires
- Node 24 or later, and Chrome, Edge or Brave.
