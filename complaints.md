# Agentation: open complaints (22), read 2026-12-07, re-checked 2026-12-12

Pin **Fix** on any you want Pin Quiver to solve, **Explain** on any that's unclear.

## Giving the note

| No. | Complaint | Pin Quiver today |
|---|---|---|
| 120 | Can't attach reference images to a note ("make it look like this") | Solved. `Ref` in the note card takes a pasted, dropped or picked picture, and `notes.md` links it |
| 218 | Disabled buttons can't be picked | Solved |
| 183 | Layers on the page steal the click | Solved |
| 172 | Switching it on closes popups | Solved with `--live`. Tested 2026-12-12: an open modal dialog and a hover menu were both captured |
| 236 | Hover label covers what you're pointing at | Solved (no hover label) |
| 191 | Hover label cuts off the name; wants styles shown | Doesn't apply, and we show no styles |
| 178 | Marks drift when the window is resized | Solved (marks scale with the picture) |

## Notes reaching the agent

| No. | Complaint | Pin Quiver today |
|---|---|---|
| 238 | Save fails silently | Solved |
| 228 | Notes land under the wrong page after moving around an app | Solved (one review is one page) |
| 226 | Notes get duplicated after a reload | Solved. Unsent pins are kept and come back after a reload or a restart (tested 2026-12-07) |
| 225 | React component names sometimes missing | Solved. Each pin records the component path from the React fiber, for example `Pricing > PlanCard > PriceTag`. Vue, Svelte and Astro too |
| 60 | Wants React 19 and Next.js 16 component detection | **Solved for React 19** (tested 2026-12-12 on a React 19.3 dev build, with `memo`). Next.js 16 not tested |
| 170 | Wants to jump to the source file and line | **Solved for files** (Markdown, text, code, tables, HTML): each pin names the source line. On live addresses only Svelte and Astro dev servers give a file and line. React and Vue give the component name, not the line |

## Sharing and history

| No. | Complaint | Pin Quiver today |
|---|---|---|
| 66 | Wants notes saved as files, for history | Solved |
| 162 | A manager wants to send notes to developers | Solved. Share (`E`) makes one review file with every round's pictures, pins, notes and replies. It loads nothing from the network |

## Setup and looks

| No. | Complaint | Pin Quiver today |
|---|---|---|
| 174 | Toolbar sometimes loads with no styling | Doesn't apply |
| 159 | Wants to customise the toolbar | Doesn't apply |
| 235 | Breaks across Node versions | Doesn't apply |
| 232 | Skill install makes a broken link | Doesn't apply |
| 237 | Package page has no link to the code | Doesn't apply |
| 197 | Wants to connect to another agent system (AG-UI) | Doesn't apply |
| 230 | Not a complaint: a fan's demo video | |

"Solved" means the design avoids the problem. 218 was reproduced and tested side by side. 172, 225 and 60 were tested on 2026-12-12.
