# Pin Quiver: handoff (2026-12-07)

## Goal
Julian marks anything an agent made (page, document, PDF, image) by clicking or dragging a map-style pin and writing a note tied to that spot; the agent acts on each pin.

## Done
- Read Agentation's issue log and ran it: good at text, misses disabled buttons. All 22 open complaints are in `complaints.md`.
- Built our own tool. First loop worked: 6 pins on the sample report, all fixed.
- Julian picked **C, command bar**; built and committed (local only).

## Current state
- Works: HTML, Markdown, text, image, PDF, localhost address. `--wait` returns pins to the agent on Send.
- Julian has **not yet reacted** to the built command bar. A `--wait` copy was left open on the sample report; it ends with that session.
- Design check (page-build step 5) not run.
- First real use (2026-12-07): 3 pins on a copy of Substack draft `04-opus-5-6.md`, all handled; Julian liked how the changes were handled ("the tool is good"). No specific verdict on the command bar's look.
- Open: whether to copy the two edits from `.pins/review/` into the original draft (Build owns it).
- A pin marked Explain carried a request for a change; the colour and the note can disagree, and the note won.

Run: `node ~/OS/active/pin-quiver/pin.js <file or localhost url> [--wait]`. Pins save to `.pins/<file>-<time>/notes.md` beside the file. As the agent, start it with `--wait` in the background.

## Next steps
1. Get Julian's verdict on the command bar while he uses it on real files. Don't demo it on a picture of itself (rejected).
2. Ask which complaints to solve (he asked to look; hasn't chosen). Suggested: keep unsaved pins across reload (now only a warning), attach own reference images (#120).
3. Run the design check; add keyboard-only pin placing.
4. Try it on another real piece of work (a page or PDF).
5. Optional: live per-pin agent status (not built).

## Key files
- `pin.js`: renders input to a picture plus text positions, local server, writes notes
- `ui.html`: the whole interface
- `pdf.py`: PDF pages, uses `.venv` (this Mac's Swift tools are mismatched)
- `complaints.md`: Agentation complaints and our coverage
- `sketches/agentic.html`: A, B, C sketches
- `examples/report.html`: invented sample

## Decisions and preferences
- **Own code only:** Agentation's licence bars competing products.
- **Pin on a snapshot**, so anything visible can be pinned. Cost: no open popups or logged-in pages.
- **Keep the retro pixel mini pin** (Julian). Red Fix, yellow Explain, green Keep.
- **Feel:** high tech, cutting edge, agentic (Julian).
- **Rejected, don't offer again:** the first three plain looks; the dark mono-font pixel screen ("not quite": screen and zap); Windows 95 ("isn't doing it for me"); any lightning. Physical-object sketches (leather quiver, steel dish, foam rail) were passed over for a digital feel.
- Show rough sketches before a full rebuild; two full builds were rejected.
- Registered as an ordinary project (experiment slots were full); Julian hasn't objected or confirmed.
- Not filed in `~/OS/ideas/` (Build workspace owns it). Related: idea 9, Highlight to Prompt.

## Known gaps
No keyboard pin placing; pins don't carry to a new version; PDF text under a pin can have stray characters; Agentation is better for live apps and React component names.
