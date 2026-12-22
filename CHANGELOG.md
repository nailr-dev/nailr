# Changelog

## 1.2.0: measured results, agents on Send, `nailr check`, motion tuning

### Added
- **Motion tuning.** In USE, `MOTION` lists the moves you just saw in your app and plays one side by side: as it is, and versions that each change one thing. Pick one, press `More like this one`, or type the time and travel. The choice is a Fix pin with exact values. Next round, set the move off again in USE and the pin reads `PASS` or `FAIL`.
- **Rules from what you repeat.** The same wish on three different elements is offered as a rule in the waiting card (`Plug in`). One click saves it to `DESIGN.md`.
- **The review format is documented.** `docs/review-format.md` describes `notes.md` and `replies.json` for any agent or tool. The tests run its examples.
- **`nailr check`.** Measures approved Keep pins and "Done when" targets again, for CI. `nailr check page.html --save` writes them to `nailr.checks.json`, `nailr check` reads it and exits 1 when one broke. `--base=https://preview.example` runs pages saved from an address on another host, `--strict` also fails what could not be decided, `--json` prints data.
- **Send leads to an agent.** The first Send asks who fixes the notes: an agent found on this machine, or your own. The answer is saved. A sent round that nobody works on says `No agent is working on them yet`, with `Start` (`G`) and `Copy prompt`, and the timer waits for the agent's first step. `/save` returns `agent: started` or `none` (it was `started: true`), and `POST /start` starts an allowed agent on notes that are already sent.
- **Plain answer first.** A reply can carry `detail` next to `reply`. The card and the review view show the plain answer, with the files, lines and values behind `Details` (`D`). The review file has the same section. Old replies still work.
- **The pulse goes into the pin.** While the agent edits, one pulse runs to its pin, two lights go round the badge, and the ring fades.
- **Done when.** A Fix note can say what done looks like in words the page can be measured against (`contrast at least 4.5:1`, `padding to 16px`). The note card reads the target back before Send, `notes.md` tells the agent, and the next round reads `PASS` or `FAIL` with the measured value in the tab, the review view, the review file, `pin_reload` and `--reload --json`. Before this, any change under a pin read `FIXED`, also one that missed what the note asked for. A pin with no target is judged as before.

### Changed
- **A landed round shows the new page clean.** The frames of last round's pins are drawn as the round lands, then fade and rest hidden. Only the small result badges stay. Point at a badge, move keyboard focus to it or open its pin, and that pin's frame is back. A broken Keep keeps its red frame. Result badges no longer sit on top of each other.
- **Earned freedom.** The agent's room grows with the rules the reviewer saves in Nailr. A rule written straight into `DESIGN.md` is followed but does not count, so an agent cannot raise its own room (the record is `~/.nailr/saved-rules.json`). Under 5 rules: on the pin (a fix changes what its pin points at, and may adjust what sits right beside it when the note needs that). From 5: around the pin. From 15: free hand (other parts of the page too, where a rule covers it). `notes.md` and `pin_reload` state what the room allows, the agent panel shows the level and the rules still needed, and the tab says so when a saved rule opens more room. A round keeps the room it was sent with.
- **Drift names the pin a change came with.** Drift no longer treats every change outside a pin as a mistake: a change within 120px of a last-round Fix pin is tagged with that pin ("New text · with R1·3"), and `pin_reload` tells the agent "beside pin 3" or "away from every FIX pin". The one-click note on a drift tag asks for the change to be put back. Keep pins are as strict as before.
- The soft glow behind the beams is left out on slow or virtual graphics, where it cost about 300ms a frame.
- The Claude Code plugin starts `@nailr/cli@1.2.0`.

### Fixed
- Reply labels on the page and result tags in the review view sit in the middle of their boxes.
- A pin on a whole picture (`svg`, `figure`) no longer lands on a small shape inside it in the next round.

## 1.1.1: first npm release, as `@nailr/cli`

### Changed
- npm refused the name `nailr` as too close to `sails`, so the package is `@nailr/cli`. Run it with `npx @nailr/cli page.html`. After `npm install -g @nailr/cli` the command is still `nailr`, and `pin` still works.
- The Claude Code plugin starts `@nailr/cli@1.1.1`.
- Everything below from 1.1.0, which was never on npm.

## 1.1.0 (never on npm): rename to Nailr, npx install, server and UI fixes

### Changed
- Pin Quiver is now **Nailr**. The command is `nailr`; `pin` still works. The npm package is `nailr`, so `npx nailr page.html` runs it with nothing installed first.
- New mark, Pure Flush: a beam that stops flush against a datum bar. One pixel map (`brand/mark.json`) still draws the favicon, the top-bar mark, the review file header and the terminal banner; `node brand/build.js` redraws every copy. The wordmark is `NAIL[R]` in Geist Mono.
- Settings live in `~/.nailr`, rounds in `.nailr/`, repo config in `nailr.config.json`. An old `~/.pin-quiver`, `.pins` or `pin.config.json` is still used when it is the only one, so nothing is lost and nothing is moved (`lib/paths.js`).
- The package ships 35 files (`files` in `package.json`), not the whole repo.

### Fixed
- An npm or npx install no longer writes into its own folder: pasted text and pictures go to `~/.nailr/pasted`, and the PDF helper can live in `~/.nailr/venv`.
- `doctor` finds the TUI package where npm puts it for npx and global installs.
- A pin that was sent no longer comes back as a draft when a second pin is dropped under `--stay`. The same pin dropped again next round is kept.
- A pin deleted just before a tab reload stays deleted.
- Closing the last tab no longer ends a `--stay` session while the agent still needs it.
- A `/save` that fails leaves no round folder and does not use up a round number.

## 1.1.0, engine and agent side (built as 1.0.5a)

### Added
- `pin mcp`: an MCP server on stdin and stdout with five tools (`pin_open`, `pin_notes`, `pin_notify`, `pin_ask`, `pin_reload`). No new dependencies. `pin_reload` returns how each pin of the last round measured.
- Runtime errors in the notes: console errors, uncaught exceptions, failed requests and HTTP answers of 400 or more, from the capture and from USE mode. Two lines in `notes.md`, the full log in `runtime.json`. A clean page adds nothing. Secrets are blanked.
- Each pin block says the view (width, colour scheme, theme) and the design tokens the element's CSS reads. React dev builds add where the JSX was written.
- `--reload --json` and `POST /reload` return the measured results, drift counts by kind and runtime errors of the new round.
- `npm run qa` checks what Send posts against `notes.md` and `pins.json`. CI runs it.

### Fixed
- The drift radar now flags deleted elements. Before, it only looked at boxes that still existed.
- A note cut for length can no longer end in half an emoji.
- No field can push a pin block past 1.5 KB. Before, a long source name or route did.
- A note can no longer add a fake `## Pin` heading to `notes.md`.
- A PNG with a cut-short header returns "unknown picture". Before, it threw.
- A pin in the middle of a wide element with no class or id now follows that element after its text is rewritten. Before, it moved to a neighbour, and the agent's claims for it were not checked.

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
