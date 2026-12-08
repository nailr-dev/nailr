# Pin Quiver: handoff (2026-12-08, v0.3)

## Goal
Julian marks anything an agent made (page, document, PDF, image) by clicking or dragging a map-style pin and writing a note tied to that spot; the agent acts on each pin, and Julian checks the result on the next round.

## Done
- v0.1: own tool built after reading Agentation's 22 complaints (`complaints.md`). Julian picked **C, command bar**. First real use on a Substack draft: "the tool is good".
- v0.2 (committed locally): iterated to usable on every kind of output, with two Haiku researchers (competitor interfaces, user complaints).
- v0.3 (2026-12-08, committed locally): interface rebuilt as **Queue** (Julian's pick, sketch B in `sketches/v3.html`). A dark purple rail lists every note with its state and holds the note box and Send; the page sits on light blue. The pixel pin and the corner brackets are gone: a note marks its spot with a see-through wash of its type colour over the text or area, with a number tag in the margin. Hovering shows what a click would mark.

## Current state
Run: `pin <what> [--wait] [--mobile | --width=N]` (`pin` is a link in `~/.local/bin` to `pin.js`). As the agent, start it with `--wait` in the background; the pins print when Julian sends.
- **Opens:** HTML, Markdown, text and code (line numbers), CSV/TSV (table), JSON, PDF, Word/RTF (via `textutil`), pictures, a local address, `--paste` (clipboard text or picture), `-` (piped text). Refuses PowerPoint, Excel, Keynote with "export to PDF".
- **Long pages** are cut into sharp parts between lines (was one 75,000-pixel picture).
- **Each pin tells the agent:** the note, the exact source line (files), the quoted text or nearest text, a close-up picture, and position. Notes file: `.pins/<file>-<time>/notes.md`, plus `pins.json`.
- **Nothing is lost:** unsent pins are kept by the command and come back after a reload or restart. If the command dies, the page says so and offers "Copy notes as text". Closing the tab frees a waiting agent.
- **Second round:** the agent writes `replies.json` beside the notes and reopens. Last round's pins show grey, moved to where their text is now, with Julian's note, the agent's reply, and a plain check of whether the text under the pin actually changed. Julian picks "Looks right" or "Follow up".
- **Editing:** drag a note's number tag to move it, type buttons retype the selected pin, Esc cancels an empty new pin, an overall note needs no pin, Fix/Explain pins need a note before sending.
- **Keys:** 1/2/3 type, P drop a pin mid-screen, Alt+arrows move it, `,` `.` step, Delete remove, Cmd+Enter send.
- Tests (scratch scripts, not kept): 9 file types end to end, 16 behaviour checks, long-document and PDF round trips. Slop detector: no findings.

## Next steps
1. Julian approved the v0.3 look on 2026-12-08 ("I really like this"). Keep it; change it only on his word. Still open: his verdict from real use. `complaints.md` is open with his 6 unsent notes.
2. His choice of which Agentation complaints to solve (`complaints.md`).
3. `pin` skill written at `~/.claude/skills/pin/` (2026-12-07). Not yet compared with a no-skill run; its first real use is the test.
4. Possible: several pictures in one review (compare options); reading the blocked review sites (G2, Capterra) in a browser.

## Key files
- `pin.js`: renders input to pictures plus text positions, local server, drafts, rounds, writes notes
- `ui.html`: the whole interface
- `pdf.py`: PDF pages and text lines, uses `.venv`
- `complaints.md`: Agentation complaints and our coverage
- `sketches/agentic.html`: A, B, C sketches; `examples/`: invented samples

## Decisions and preferences
- **Own code only:** Agentation's licence bars competing products.
- **Pin on a snapshot**, so anything visible can be pinned. Cost: no open popups or logged-in pages.
- **Look (2026-12-08):** Queue layout, light blue and dark purple (Julian's words). Red Fix, amber Explain, green Keep; lavender is last round. Marks are soft washes, strength set by `--wash` in `ui.html`.
- **Dropped by Julian:** the pixel pin ("would benefit from not having the pin anymore"), the command bar layout, and corner brackets as marks ("don't love how it looks with the brackets"). Sketches A (Margin) and C (Bar and strip) were not picked.
- **Feel:** high tech, cutting edge, agentic (Julian).
- **Rejected, don't offer again:** the first three plain looks; the dark mono-font pixel screen; Windows 95; any lightning; physical-object sketches. Don't demo it on a picture of itself.
- Show rough sketches before a full rebuild; two full builds were rejected.
- If a note and its colour disagree, the note wins (told to the agent in `notes.md`).
- Research (2026-12-07): the most repeated complaints elsewhere were too little context for the agent, the agent claiming a change that did not happen, and losing track of which notes were handled. Evidence is thin (GitHub issues, two Hacker News threads; review sites were blocked) and quotes are unverified.

## Known gaps
Phone width: the rail moves under the page and works, but a desktop-width snapshot needs sideways panning; it only serves on this Mac anyway. Number tags for text at the very left edge of a page sit just outside it. Mac only (`open`, `textutil`, `pbpaste`). Pictures and live addresses have no source lines. An area pin lists at most 6 texts. No direct editing of the text (only notes). Agentation is better for live apps and React component names.
