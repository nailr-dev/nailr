# Pin Quiver: handoff (2026-12-08, v0.4)

## Goal
Julian opens anything an agent made (page, document, PDF, picture), clicks the spots he wants changed and writes a note on each. The agent acts on every note, replies, and reopens it so he can check.

## Done so far
- v0.3: own tool, many file types, second-round check, `pin` skill in `~/.claude/skills/pin/`, listed in `~/OS/CLAUDE.md`.
- v0.4: black glass left panel, Orbitron headings, Exo 2 text, the page floats in from above on every load.
- All committed locally. Nothing pushed.

## Current state
- Works: `pin <file | localhost address | --paste> [--wait] [--mobile]`.
- Notes land in `.pins/<file>-<time>/notes.md`; the agent answers in `replies.json` beside it.
- v0.4 tested by throwaway scripts at desktop and phone widths. Not checked: second-round view in the new look, keyboard focus, contrast.
- He has not yet judged the built black glass panel or the paper drop.
- The `complaints.md` review was closed unsent, so no command is waiting. Unsent draft notes (9, no text, some look like test clicks) are saved and return with `pin complaints.md --wait`.
- `examples/report.html` still carries the 2026-12-08 demo changes (centered Orbitron heading, fine grid, Orbitron axis labels, reworked summary). Not committed. Julian has not said whether to keep them or reset with `git checkout examples/report.html`.
- The `pin` skill has not been compared with a no-skill run (his skill rules ask for it).

## Next steps
1. **Unanswered:** he said "I want you to be able to differentiate yourself form the panel". Ask which he meant: (1, recommended) Claude's replies look clearly different from his notes in the left panel, since both share one list in similar text, or (2) the paper stands apart more from the panel. He replied only "," so ask again.
2. Get his verdict on the panel and the paper drop (`pin complaints.md --wait`, in the background).
3. Act on any complaint notes he sends; they say which complaints to solve.
4. Get his verdict from real use on a real piece of work.
5. Offered, unanswered: saving the look as the project's own design file.

## Key files
- `pin.js`: snapshot, local server (serves `fonts/` without the token), drafts, rounds
- `ui.html`: the whole interface; `arrive()` is the paper drop
- `complaints.md`: Agentation complaints and our coverage
- `sketches/`: `v3.html` (layout), `fonts.html` (100 fonts), `metal.html` (finishes), `glass-fonts.html`

## Decisions and preferences
- **Look:** Queue layout, black glass left panel with cyan lit selection (picked over brushed purple metal and polished silver; he wants a crisp, high-quality, reflective control panel), light blue page area, soft type-colour washes with number tags (`--wash`). Change it only on his word.
- **Fonts:** Orbitron headings, Exo 2 text (he wanted futuristic or robotic). Replaces his earlier Funnel Sans and Josefin Sans pick.
- **Paper drop:** a loose sheet flies in from the top and lands in frame for each request, whatever the output type. He called it a minor intro edit "I want to try out", so it may be tuned or removed. Any click or key ends it; off under reduced motion.
- **Dropped, don't offer again:** the pixel pin; corner brackets; floating command bar; `v3.html` sketches A (Margin) and C (Bar and strip); plain looks, dark mono pixel screen, Windows 95, lightning, physical-object looks.
- **Rough sketches before any change of visual direction.** Two full builds were rejected before he saw options.
- **Own code only:** Agentation's licence bars competing products.
- **Snapshot, not live page**, so anything visible can be marked. Cost: no logged-in pages or open popups.
- If a note and its label disagree, the note wins.
- Don't demo the tool on a picture of itself.
- The user research is thin (review sites blocked, quotes unverified). Don't cite it as fact.

## Parked: future iteration (2026-12-08)
**Keeps become design rules.** Parked by Julian; don't build until he picks it up.
- Idea: each "Keep as is" pin from a review he runs becomes a suggested rule for the project's design file, tagged with its use case (e.g. "Reports"). He approves, edits or rejects each one, and approved rules are read before the next design job of that type.
- Shape proposed: draft one suggestion per keep (what it is, why it worked from his note, the use case, the pin picture) → a review file per project that merges repeats and counts them ("kept 3x on report pages") → he reviews the queue in Pin Quiver itself (Keep approves, Fix edits the wording, a third choice rejects) → only approved rules go into the design file.
- Open questions for him: (1) his 3 lines: hunch, what good looks like, one reference or "not this"; (2) do "Looks right" accepts count as well as keeps; (3) where approved rules go (recommended: the project's own design file under a use-case heading; the global `~/.claude/design.md` only when he says so per rule).
- Risks: only his own reviews should count (the 2026-12-08 demo keeps came from a guest), so the tool needs to know who reviewed; one keep is a suggestion, not a rule; Pin Quiver's area is Build, so the build may belong in a Build session.

## Known gaps
Mac only. A phone-width window needs sideways panning. Pictures and live addresses get no source lines. When fetching Google fonts, save one file per weight (an earlier script kept only bold).
