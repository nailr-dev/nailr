# Pin Quiver: handoff (2026-12-07)

Pin comments on anything an agent made; the agent reads `.pins/<file>-<time>/notes.md`.
Run: `node ~/OS/active/pin-quiver/pin.js <file or localhost url>`

## State
- v0.1 works: HTML, Markdown, text, image, PDF, localhost URL.
- 2026-12-07: Julian rejected Windows 95 and lightning; wants high tech, cutting edge, agentic; keeps the pixel pin. Sketches in sketches/agentic.html (A glass, B control room, C command bar). **Waiting on his pick.** Live per-pin agent status is not built.
- First full loop done 2026-12-07: Julian placed 6 pins on the sample report, the agent fixed all 6. Not yet tried on real work.

## Why it differs from Agentation (their issue log, read 2026-12-07)
Own code only: their licence (PolyForm Shield) bars competing products.
| Their issue | Here |
|---|---|
| #120 no images with a note (open) | every pin has a close-up picture |
| #218 disabled buttons can't be picked (open, reproduced) | pins sit on a picture, so anything can be pinned |
| #183, #172 overlays/popovers get in the way (open) | no overlay on the live page (cost: can't open a popover and pin it) |
| #238 silent save failure (open) | says "Not saved" |
| #226, #228 duplicated or misfiled notes (open) | one folder per review, no sync |
| #66 file export (open) | notes are plain files |
Agentation is better at: live app states, React component names, agent replying inside the tool.

## Known gaps
- No keyboard-only way to place a pin.
- Pages needing a login can't be captured (fresh browser).
- Pins are not carried to the next version of a file.
- PDF text under a pin can contain stray characters.
