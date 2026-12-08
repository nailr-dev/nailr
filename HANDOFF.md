# Pin Quiver: handoff (2026-12-08, v0.3)

## Goal
Julian opens anything an agent made (page, document, PDF, picture), clicks the spots he wants changed and writes a note on each. The agent acts on every note, replies, and reopens it so he can check.

## Done so far
- v0.1: own tool, built after reading Agentation's 22 complaints (`complaints.md`).
- v0.2: works on every kind of output; unsent notes survive reloads; second-round check with the agent's replies.
- v0.3: interface rebuilt as **Queue**. Julian approved it on 2026-12-08: "I really like this".
- `pin` skill written (`~/.claude/skills/pin/`), listed in `~/OS/CLAUDE.md`. `pin` command linked in `~/.local/bin`.
- All committed locally. Nothing pushed.

## Current state
- Works: `pin <file | localhost address | --paste | -> [--wait] [--mobile]`. Opens HTML, Markdown, text, code, CSV, JSON, PDF, Word, pictures. Refuses PowerPoint and Excel ("export to PDF").
- Each note gives the agent the source line, the quoted text, a close-up picture and a position (`.pins/<file>-<time>/notes.md`). The agent answers in `replies.json` beside it.
- Second round shows last round's notes with the reply and whether the text under each really changed.
- Tested by script only: 9 file types, 16 behaviour checks. The test scripts were scratch files and are gone.
- **Open review:** `complaints.md` has 6 unsent notes from Julian (2 Fix, 4 Keep, no text yet). The waiting command belonged to the last session. Run `pin complaints.md --wait` again in the background; his notes come back.
- The `pin` skill has not been compared with a no-skill run (his skill rules ask for it).

## Next steps
1. Reopen `complaints.md` as above and act on the notes Julian sends. They say which complaints to solve.
2. Get his verdict from real use on a real piece of work.
3. He was offered, and has not answered: saving the look as the project's own design file.
4. Possible later: several pictures in one review; reading the blocked review sites (G2, Capterra) in a browser.

## Key files
- `pin.js`: snapshot, local server, drafts, rounds, writes notes
- `ui.html`: the whole interface
- `pdf.py`: PDF pages and text lines (uses `.venv`)
- `complaints.md`: Agentation complaints and our coverage
- `sketches/v3.html`: the three directions he chose from

## Decisions and preferences
- **Look is approved; change it only on his word.** Queue layout: dark purple rail listing every note, page on light blue (his colours). A note tints its spot with a soft wash of its type colour, number tag in the margin. Red Fix, amber Explain, green Keep, lavender for last round. Wash strength is `--wash` in `ui.html`.
- **Dropped by Julian, don't offer again:** the pixel pin ("would benefit from not having the pin anymore"); corner brackets ("don't love how it looks"); the floating command bar; sketches A (Margin) and C (Bar and strip); earlier plain looks, the dark mono pixel screen, Windows 95, lightning, physical-object looks.
- **Rough sketches before any rebuild.** Two full builds were rejected before he saw options.
- **Own code only:** Agentation's licence bars competing products.
- **Snapshot, not live page**, so anything visible can be marked. Cost: no logged-in pages or open popups.
- If a note and its label disagree, the note wins.
- Don't demo the tool on a picture of itself.
- The user research is thin (review sites were blocked, quotes unverified). Don't cite it as fact.

## Known gaps
Mac only. A phone-width window needs sideways panning. Pictures and live addresses get no source lines. A tag for text at a page's left edge sits just outside the page.
