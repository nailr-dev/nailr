# Nailr UI Language

Single source of truth for every surface in `ui.html`. Replaces the `VISUAL RULES` section in `CLAUDE.md`.
If a new element breaks a rule here or invents a new part, it does not ship.

One thesis governs every choice: **a calm light table that turns red-pen reviews into agent taste memory.**
The workbench stays matte, flat, and quiet so the reviewed page owns the room. Light and motion appear only when state changes.

---

## 1. Primitives

### Type
Two bundled variable fonts only (`fonts/hubot-sans-latin-var.woff2`, `fonts/geist-mono-latin-var.woff2`). No system fallback as a primary face, no italics, no negative-kerning display tricks.

| Role | Font | Size | Weight | Line height | Used for |
| --- | --- | --- | --- | --- | --- |
| Mono readout | `Geist Mono` | `10.5px` | `450` or `600` | `1` | Tags, badges, key hints, timestamps, readouts, section labels |
| Body and controls | `Hubot Sans` | `12.5px` | `450` (text) / `600` (actions, active tab) | `1.45` (body) / `1` (controls) | Notes, replies, status line, buttons, tabs, rows |
| Panel title | `Hubot Sans` | `15px` | `600` | `1.25` | Panel headers, note card primary prompt |
| Review title | `Hubot Sans` | `17px` | `600` | `1.25` | Heading of the active item in a full-screen view (Review, Motion) only |

Allowed font sizes: `10.5px`, `12.5px`, `15px`, `17px`.
Allowed font weights: `450`, `600`.
No other font sizes or weights are permitted in `ui.html`.

### Colour jobs
Both built-in skins (`skins/default.css` Obsidian and `skins/alabaster.css` Studio Paper) must define this exact token set. Every token has one job. No accent is used as decoration.

| Token | Job |
| --- | --- |
| `--desk` | Outer window frame behind the stage |
| `--paper` | Stage ground under the reviewed sheet |
| `--bar-bg` | Top rail background |
| `--cell` | Unlit square cell and rail slot at rest |
| `--recess` | Recessed text inputs and inset blocks |
| `--raised` | Solid matte panel surface (note card, notes list, history, review sidebar, agent, share, waiting card) |
| `--glass` | Floating popover backing when layered directly over the reviewed page |
| `--grid` | Faint 36px stage registration grid |
| `--ink` | Primary text and active tab ink |
| `--ink-2` | Secondary text, inactive controls, tag ink at rest |
| `--ink-3` | Muted labels, keys, timestamps, separator squares |
| `--hair` | 1px structural hairline between rows and sections |
| `--line` | 1px outer panel border, tag outline, timeline spine |
| `--rim` | Specular top edge on floating popovers (subtle; no glow) |
| `--orb-bg` | Backing behind the Bayer 8x8 agent companion |
| `--work-bar` | Horizontal gradient for active working beams |
| `--mark-a`, `--mark-b`, `--mark-c` | Tail-to-head stops of the mark beam and one-shot light beam |
| `--on-ink` | Text drawn on solid `--ink` |
| `--hot` | White-hot head of an active beam |
| `--fix` | Fix pin kind, open fix cells, Follow up / Re-pin action |
| `--ask` | Explain pin kind, agent asking state |
| `--keep` | Keep pin kind, accepted/fixed state, Accept action |
| `--cyan` | Active focus, registration nodes, Wipe handle, live status/tab beam |
| `--drift` | Unrequested change (Drift) pin kind |
| `--checks` | Lint check pin kind |
| `--alarm` | Broken Keep, error status, rejected/unchanged verdict |
| `--cta-bg` | Fill of the single primary `Send` button |
| `--cta-ink` | Text of the single primary `Send` button |
| `--pin-ink` | Text inside filled pin number badges (`.bd`) |
| `--window-edge` | Outer edge contrast ring on the workbench frame |
| `--window-drop` | Drop shadow beneath the workbench frame |
| `--shadow-pop` | Elevation shadow on floating panels |
| `--sheet-shadow` | Edge ring and drop shadow on the reviewed page sheet |

### Colour planes (B+, grainy and slightly glowy)
Coloured light gets one material: a spectral gradient with a fine monochrome film grain on top. These tokens live in `ui.html` `:root`, not in `skins/*.css`, because both skins share them (Paper only swaps `--g-cta` on `html.light`).

| Token | Job |
| --- | --- |
| `--grain-rich` | `feTurbulence` monochrome grain (128px tile, `overlay` blend) over every colour plane and the beam |
| `--g-fix`, `--g-ask`, `--g-keep`, `--g-cyan`, `--g-drift`, `--g-alarm` | `122deg` kind gradient (deep, base, pale) for `.bd`. `--g` follows `--c` where the kind colour is set (`--checks` maps to `--g-ask`). |
| `--g-cta` | `#send` gradient: cyan on Obsidian, dark ink (`#0B0E14 -> #1D4A6E`) on Paper |

A plane has three layers: grain over gradient, a `1px` inner rim plus a soft inner top light, and one tight `12px` backlit bloom at `34%` of `--c` (Paper: `0 2px 8px` at `24%`). Matte surfaces (panels, rows, tags, text) never get the grain, the gradient or the bloom.

### Corners
Three radii only. No `3px`, `4px`, `8px`, or `50%` circles.

| Radius | Used for |
| --- | --- |
| `6px` | Panels (`.pn`) |
| `2px` | Controls (`Send`, inputs), pin badges (`.bd`), state tags (`.tag`) |
| `0px` | Square cells (`.cells s`), scroll rail cells (`.rail s`), registration nodes (`.nd`), frames (`.fr`), separators (`.sep`), beams (`.beam`), picture wipes (`.wipe`) |

### Spacing
One scale only: `4, 6, 8, 12, 16, 24px` (plus `3px` only inside `.cells` and `.rail`).

- A space character is never the gap between two elements.
- Label to its value: `6px`.
- Icon, square indicator, or badge to its text: `8px`.
- Items in one horizontal row (top bar groups, action bars, tabs): `16px` or `24px`.
- Panel padding: `12px 16px` (header and footer), `16px` (body), `24px` (full-screen Review card).
- Section separation: `24px` empty space, or a `1px` `--hair` line with `12px` on each side.
- Grouping rule: the gap between two groups must be at least twice the gap inside a group.

---

## 2. Parts

Every surface in `ui.html` is built exclusively from these parts. Each part has one CSS class and one job.

### Panel (`.pn`)
- **Anatomy:** Flex column on `--raised`, `6px` radius, `1px` `--line` outline (`box-shadow: 0 0 0 1px var(--line)`), `overflow: hidden`. Contains optional `.pn-h` (header), `.pn-b` (scrollable body with `.rail`), and `.pn-f` (footer).
- **States:** Default; `.focus` (adds the 4 corner registration nodes `.nd` on the single active panel). Opening plays one top-edge light pass (`900ms`).
- **Don'ts:** Never nest a panel inside a panel (no inner cards in Round History or Notes). Never use `backdrop-filter` blur or tinted fills on docked panels.

### Panel header (`.pn-h`) and section header (`.sec`)
- **Anatomy:** `.pn-h` is a single horizontal row, `min-height: 48px`, `padding: 12px 16px`, `gap: 12px`, `border-bottom: 1px solid var(--hair)`. Holds title (`.t-title`), optional summary cells/tag, and close action. `.sec` is a quiet inline compartment label (`padding: 16px 16px 6px`, `gap: 8px`, `10.5px` mono `--ink-3`).
- **States:** Static.
- **Don'ts:** No typographic eyebrows above headlines. No section numbering (`01`, `02`).

### Row (`.rw`)
- **Anatomy:** Grid (`auto 1fr auto`), `gap: 6px 8px`, `padding: 12px 16px`, separated by `1px` top `--hair` (none on first child). Holds pin badge (`.bd`), kind/meta mono text, state tag (`.tag`), note text, and optional one-line reply preview.
- **States:** Rest; `:hover` (4% `--ink` wash); `.cur` (selected: 7% `--ink` wash + `2px` left inset bar in the pin's kind colour `--c`). Enters staggered (`45ms` per row).
- **Don'ts:** Never wrap rows in rounded boxes or cards. Never use dashed borders between rows.

### Badge (`.bd`)
- **Anatomy:** Pin identifier (`01`, `R1·1`), `10.5px` mono `600`, `#000` ink on both skins, `padding: 3px 4px`, `2px` radius. Fill is a B+ colour plane: `--grain-rich` over the kind gradient `--g` (default `--g-fix`), inner rim, `12px` bloom in `--c`.
- **States:** Static on panels (the bloom is the plane's material, not a live state); on the page sheet, positioned outside the element (`badgeSpot`) so it never covers target pixels.
- **Don'ts:** Never use a badge for non-pin counts or generic labels. Badges and `Send` are the only solid filled rectangles in the UI.

### Tag (`.tag`)
- **Anatomy:** State readout only (`FIXED`, `UNCHANGED`, `OPEN`, `NOW`, `MATCHES`, `R2`, `01`). `10.5px` mono `450`, `height: 18px`, `padding: 0 5px`, `2px` radius, `1px` inset `--line` outline, transparent fill.
- **States:** Default (`--ink-2`); `.ok` (`--keep`); `.bad` (`--alarm`); `.live` (`--cyan`).
- **Don'ts:** Never add a background fill. Never use tags as decorative category chips or filter pills.

### Readout (`.ro`)
- **Anatomy:** Flex-wrap group (`gap: 6px 16px`) of `Label: value` pairs. Label is `12.5px` sans `--ink-3`; value is `10.5px` mono `600` `--ink`, separated by `6px`.
- **States:** Static; updates cleanly when measured facts change.
- **Don'ts:** Never type ` · ` between readouts. Never wrap individual readouts in bordered boxes.

### Separator (`.sep`)
- **Anatomy:** `2px × 2px` solid square (`--ink-3`), `margin: 0 8px`, `0px` radius.
- **States:** Static.
- **Don'ts:** Never type ` · `, `|`, or `/` into text strings to separate facts.

### Cells (`.cells`)
- **Anatomy:** Horizontal row of `7px × 7px` square cells (`0px` radius), `3px` gap. Unlit cells sit on `--cell` with a `1px` `--hair` inset.
- **States:** `.on` (`--keep`, subtle `6px` glow); `.open` (`--fix`, slow breath); scanning when the agent is working.
- **Don'ts:** Never round cells into dots or circles. Never glow an unlit cell.

### Action (`.act`, `.acts`) and Primary CTA (`#send`)
- **Anatomy:** `.act` is plain text (`12.5px` sans `600`, `align-items: baseline`, `gap: 12px`) with an optional `<kbd>` shortcut (`10.5px` mono `--ink-3`, aligned on the text baseline so keys never float). Grouped inside `.acts` (`gap: 24px` so sibling actions stay clearly separate from label-to-key pairs).
- **States:** Default (`--ink`); `:hover` (`--cyan`); `.go` (`--keep` for Accept); `.fix` (`--fix` for Follow up / Re-pin); `.dim` (`--ink-3` for secondary/close/back).
- **Primary CTA (`#send`):** The **only** filled button in the entire UI (`height: 30px`, `padding: 0 12px`, `2px` radius, `--cta-ink` text, `12.5px` `600`). While it can be pressed it is a B+ colour plane: `--grain-rich` over `--g-cta` (on `--cta-bg`), inner rim, `12px` cyan bloom. `:disabled`, `.sending` and `.sent` stay flat with no grain or bloom.
- **Don'ts:** No second filled button anywhere (no filled `Undo`, `Follow up`, `Save`, or `Copy` buttons). No bordered pill buttons. No 5-button style soup in the composer.

### Text tabs (`.tabs`)
- **Anatomy:** Horizontal row (`gap: 16px`) of plain text buttons (`12.5px` `600`) with optional mono count (`10.5px`).
- **States:** Inactive (`--ink-3`); `.on` (`--ink` + `2px` bottom beam `var(--beam)` flush with the tab border).
- **Don'ts:** No segmented pill containers, no background fill on active tabs.

### Scroll rail (`.rail`)
- **Anatomy:** Replaces OS scrollbars on every scrollable container (`scrollbar-width: none`). A `3px`-wide column of `0px`-radius square cells (`3px` gap) pinned `4px` from the right edge of `.pn-b` or `.main`.
- **States:** Hidden when content fits; `.show` (full opacity while scrolling, lit cells in `--cyan` show the visible viewport slice); `.idle` (`opacity: .35`, `900ms` after scroll stops).
- **Don'ts:** Never allow a native OS scrollbar to appear anywhere in the app.

### Picture wipe (`.wipe`)
- **Anatomy:** Clean before/after crop container (`0px` radius, `1px` `--line` outline, `touch-action: none`, `cursor: ew-resize`). Old and new crops share identical pixel dimensions so elements align. The target element wears a `1px` frame with 4 corner nodes (`.fr`). The drag handle is a `1px` `--cyan` vertical line with a `7px × 7px` square center node. Caption row below (`.cap`, `margin-top: 6px`) names the two rounds in `10.5px` mono.
- **States:** Idle at `50%`; dragging updates `--w` directly.
- **Don'ts:** Never draw a pin badge, check mark, or text label on top of the evidence crop.

### Chooser (`#choose`)
- **Anatomy:** A focused panel under the button that opened it: header with the question, one `.rw` for each choice (square, name in `600`, what it does in mono on the right), one line of `t-body` that says what the choice allows.
- **States:** It opens only when the answer is needed, and the answer is saved, so it opens once. `Esc` or a click outside cancels it and the action behind it.
- **Keys:** Focus goes to the panel, not to a row, so `Enter` does nothing until an arrow or `Tab` picks a row. `Tab` stays inside.
- **Don'ts:** Never preselect a choice that starts something. Never ask when there is only one possible answer.

### Registration frame and nodes (`.nd`, `.fr`)
- **Anatomy:** `1px` solid outline (`--cyan` for panel focus, `--c` for element selection) with `5px × 5px` solid square nodes (`0px` radius) at all 4 corners.
- **States:** Shown on the single focused panel (`.pn.focus`) and on pinned/wiped elements.
- **Don'ts:** Never show registration nodes on more than one panel at once. Never use circular sockets or rounded corners.

### Beam (`.beam`) and cables
- **Beam:** Flat horizontal slab (`1px` to `2px` tall for UI edges, Bayer-dithered pixel slabs on `#fx` for narrative moments), gradient `--mark-a -> --mark-b -> --mark-c` with a `--hot` white head. The `.beam` slab carries the fine `--grain-rich` overlay (`overlay` blend), no bloom.
- **Cables:** `6px` flat strips in the pin's kind colour `--c` with a subtle inner gradient and an inset white line on each edge. Plug into dedicated ports on open note cards and land on the facing side of the target.
- **Don'ts:** Never vertical columns, never soft radial blobs, never dither scattered outside a shape.

### Status line (`#status`, `.st-line`)
- **Anatomy:** Sits in the top rail beside the file/round readout. `12.5px` sans `450` (bold segments `600` in `--ink`, default `--ink-2`), `line-height: 1.25`.
- **Layout:** Never clipped with `text-overflow: ellipsis` on desktop. Gets priority flex space in the top rail (`flex: 1 1 auto; min-width: 0`); if a message is longer than the rail slot, secondary rail items yield first or the line wraps cleanly up to 2 lines without cutting words.
- **States:** Default (`--ink-2`); asking (`--ask`); alarm (`--alarm`). On every new status message, plays a `360ms` character decode followed by one left-to-right light pass (`pass(el)`, `1100ms`) across the text, then settles completely still.
- **Don'ts:** Never truncate a live status line into an unreadable fragment. Never loop the light pass while idle.

---

## 3. Motion

### Curve and durations
- **One easing curve:** `cubic-bezier(.23, 1, .32, 1)` (`--ease`).
- **Three UI durations:**
  - `200ms` — controls, hover tint, focus switch, exits (exits are always equal to or faster than entries).
  - `300ms` — panel enter (`translateY(6px) -> 0`, `opacity 0 -> 1`), row stagger (`260ms`, `45ms` step).
  - `900ms` — one-shot left-to-right light pass (`pass(el)`).
- **Three narrative moments (`0.5s` to `1.5s` on `#fx`):**
  1. **Send (`flight`):** Pin badges travel along their lanes into the agent companion.
  2. **Working (`workFX`):** Waiting card unfolds from the companion; the page makes room; steps arrive as slabs; pulses travel only to the pin the agent named.
     - **The pulse goes into the badge.** One run takes `1260ms` on `--ease`, one run each `2240ms`. The tail drains at the badge edge and never crosses the badge. The point splits into two lights, `7` effect pixels long, that run round a ring `4px` outside the badge (`588ms`, `60%` to `20%`). The ring then fades (`532ms`), and the badge grows `6%` and settles in a blue glow at `40%`.
     - The glow is a pseudo-element's shadow that only changes opacity. The live badge's own orange glow is off for that time, because blue over orange turns brown. No CSS `blur()`.
     - Nothing runs before an agent works: no pulse, no phase, no timer. The first `--notify` starts them.
  3. **Round lands (`landRound`):** Beams sweep down the page revealing the new round; earlier pins draw their frames node by node and stamp their measured verdicts.

### Signature effect: the left-to-right light pass
One clean horizontal light beam travels left to right **once** (`900ms`, `--ease`), then disappears:
1. **New status line:** A subtle luminous sheen sweeps left to right across the new status text as it arrives.
2. **Panel opening:** A `1px` beam crosses the top edge of `.pn` once (`120ms` delay).
3. **Landed result:** A single light sweep marks a newly measured verdict row or badge.

### Motion table

| What moves | Trigger | Duration | Why |
| --- | --- | --- | --- |
| Status line light pass | New status message | `900ms` | Signals fresh state without a toast banner |
| Panel enter + top beam | User opens panel | `300ms` / `900ms` | Anchors where the surface came from |
| List rows (`.rw`) | Panel opens or filter switches | `260ms` + `45ms` stagger | Gives lists rhythm and readable order |
| Hover / selection tint | Pointer or keyboard move | `200ms` | Confirms target immediately |
| Scroll rail opacity | Scroll event / `900ms` idle | `200ms` / `400ms` | Shows scroll depth, then gets out of the way |
| Open/working cells | Agent running or open items wait | `2.4s` breath (`opacity` only) | One quiet heartbeat for live work |
| Pulse into the badge, then its ring (`.pin.took`) | The agent works on that pin | `1260ms` + `1120ms` | Shows which pin is being edited |
| Send / Working / Land | Round lifecycle events | `0.5s–1.5s` | Reports real round transitions |

### What never moves
- Static panels, headers, borders, and readouts at rest.
- Buttons and tabs at rest (no idle shimmer, pulse, or hover bounce).
- The reviewed page sheet unless the user pans/zooms or a docked panel makes room.
- Any pin whose number the agent did not report (motion tells the truth).
- Anything when `prefers-reduced-motion: reduce` is active (all transitions and JS motion helpers jump immediately to their final state).

---

## 4. "Not Corny" Guardrails

Check every surface against this list before it ships:
- **No bounce** (no spring overshoot, no elastic keyframes).
- **No idle jitter** on controls, icons, or badges.
- **No glow on static things.** Light means live or selected only. The one exception is the tight `12px` backlit bloom of a coloured light plane (`.bd`, pressable `#send`, lit `.cells s.on`). It never goes on a matte surface: panels, rows, tags, text.
- **At most one moving thing per surface at rest** (for example, the breathing open cell or the live companion, never both competing with a looping shimmer).
- **No gradient blobs** or soft radial "AI glow" halos.
- **No tinted fills** on panels, cards, or tags.
- **No typed separators** (` · `, `|`). Always use `.sep`.
- **No dashed borders** anywhere.
- **No OS scrollbars** anywhere.
- **No second filled button** besides `#send`.
- **No circles** (`border-radius: 50%`) for dots, sockets, or badges.
- **No typographic eyebrows**, no italics, no Teenage Engineering hardware-panel skeuomorphism.

---

## 5. 60fps Performance Budget

Every surface and moment must hold 60fps, including under a `4x` CPU throttle:
1. **Compositor properties only:** Animate `transform` and `opacity` only (plus `clip-path` on the wipe layer). Never animate `width`, `height`, `top`, `left`, `margin`, `padding`, `border`, or `box-shadow` in per-frame loops.
2. **One shared `requestAnimationFrame` loop:** All JS-driven motion (companion, `#fx` beams, `pass(el)`, `rail(scroller)`) registers with one shared frame scheduler. Zero orphaned `requestAnimationFrame` loops or `setInterval` animations.
3. **Pause off-screen and hidden work:** Any animated element outside the viewport or inside a closed panel stops ticking via `IntersectionObserver` / visibility state.
4. **No layout thrashing:** Never read layout properties (`getBoundingClientRect`, `offsetWidth`, `scrollHeight`) inside an animation frame. Measure in a setup/resize pass before writing styles.
5. **Frame and task ceiling:** Zero long tasks over `50ms` during Send, Working, or Round lands. Dropped frames stay at zero on the three moments.
6. **Reduced motion:** `matchMedia('(prefers-reduced-motion: reduce)')` short-circuits `pass`, `stagger`, `rail`, and `#fx` jobs to their end state with zero frames queued.

---

## 6. Automated Enforcement (Phase 2 Lint Contract)

`npm run motion` enforces this document mechanically on Obsidian (`1440px`), Paper (`1440px`), and Obsidian (`390px`). A build fails if any visible surface contains:
- A font size outside `{10.5, 12.5, 15, 17}px` or a weight outside `{450, 600}`.
- A border radius outside `{0, 2, 6}px`.
- A spacing gap off `{4, 6, 8, 12, 16, 24}px` (`3px` is allowed only on `.cells` and `.rail`).
- A second filled button besides `#send`.
- A typed ` · ` separator in text content.
- A `dashed` border or a `50%` circle.
- `box-shadow` glow on a static (non-live, non-selected) element. Coloured light planes (`.bd`, `#send:not(:disabled)`) are exempt (`plane()` in `bench/lint-lang.js`); `.cells s.on` passes as live. Matte panels, divs and tags stay strictly glow-free.
- A visible native OS scrollbar.
- Clipped text on `#status` (`scrollWidth > clientWidth`).
- Text more than `1.5px` off the middle of its box, in a tag, a pin badge or a reply label.
- A long task over `50ms` or frame-budget breach during the three moments. On CI (`CI` set) the task budget is `300ms`: shared runners have no GPU and 2 to 3 cores, so canvas encoding and layout run many times slower than on a laptop. `MOTION_BUDGET=<ms>` sets it by hand. Locally it stays `50ms`.
