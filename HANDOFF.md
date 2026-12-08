# Pin Quiver: handoff (2026-12-08, v0.3)

## Goal
Julian opens anything an agent made (page, document, PDF, picture), clicks the spots he wants changed and writes a note on each. The agent acts on every note, replies, and reopens it so he can check.

## Done so far
- Own tool built, made to work on every kind of output, with a second-round check of the agent's replies.
- Interface rebuilt as **Queue**. Julian approved it on 2026-12-08: "I really like this".
- `pin` skill written (`~/.claude/skills/pin/`), listed in `~/OS/CLAUDE.md`. `pin` command linked in `~/.local/bin`.
- All committed locally. Nothing pushed.

## Current state
- Works: `pin <file | localhost address | --paste> [--wait] [--mobile]` (`pin --help` lists the file types).
- Notes land in `.pins/<file>-<time>/notes.md`; the agent answers in `replies.json` beside it. The `pin` skill describes the loop.
- Tested by script only (9 file types, 16 behaviour checks); the scripts were scratch files and are gone.
- **Open review:** `complaints.md` has 6 unsent notes from Julian (2 Fix, 4 Keep, no text yet). The waiting command belonged to the last session. Run `pin complaints.md --wait` again in the background; his notes come back.
- The `pin` skill has not been compared with a no-skill run (his skill rules ask for it).

## Next steps
1. Reopen `complaints.md` as above and act on the notes Julian sends. They say which complaints to solve.
2. Get his verdict from real use on a real piece of work.
3. He was offered, and has not answered: saving the look as the project's own design file.

## Key files
- `pin.js`: snapshot, local server, drafts, rounds, writes notes
- `ui.html`: the whole interface
- `complaints.md`: Agentation complaints and our coverage
- `sketches/v3.html`: the three directions he chose from

## Decisions and preferences
- **Look is approved; change it only on his word.** Queue layout with a **black glass** left panel and cyan lit selection (picked 2026-12-08 from `sketches/metal.html`), page on light blue. Fonts: **Orbitron** headings, **Exo 2** text (picked from `sketches/glass-fonts.html`), bundled in `fonts/`. A note tints its spot with a soft wash of its type colour (strength: `--wash` in `ui.html`), number tag in the margin. He has not yet judged the built version.
- **Dropped by Julian, don't offer again:** the pixel pin ("would benefit from not having the pin anymore"); corner brackets ("don't love how it looks"); the floating command bar; sketches A (Margin) and C (Bar and strip); earlier plain looks, the dark mono pixel screen, Windows 95, lightning, physical-object looks.
- **Rough sketches before any rebuild.** Two full builds were rejected before he saw options.
- **Own code only:** Agentation's licence bars competing products.
- **Snapshot, not live page**, so anything visible can be marked. Cost: no logged-in pages or open popups.
- If a note and its label disagree, the note wins.
- Don't demo the tool on a picture of itself.
- The user research is thin (review sites were blocked, quotes unverified). Don't cite it as fact.

## Known gaps
Mac only. A phone-width window needs sideways panning. Pictures and live addresses get no source lines.
