<h1><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nailr-dev/nailr/main/brand/lockup-obsidian.svg"><img src="https://raw.githubusercontent.com/nailr-dev/nailr/main/brand/lockup-paper.svg" alt="Nailr" height="48"></picture></h1>

[Website](https://nailr.dev) · [Live Demo](https://nailr.dev/demo/) · [MCP Setup](https://github.com/nailr-dev/nailr/blob/main/docs/mcp-setup.md) · [MIT Licence](https://github.com/nailr-dev/nailr/blob/main/LICENSE)

Nailr is a visual review loop for AI coding agents. Point at what is wrong on a rendered page, write one short note, and hand your coding agent a grounded, verifiable spec without touching your app's source code.

Nailr captures local files, dev servers, PDFs, Markdown, CSVs, and images using your already-installed browser (Chrome, Edge, or Brave). It opens a fast local review workbench where you drop **Fix**, **Explain**, and **Keep** pins, compare rounds optically, catch unrequested changes, and stream live progress back while your agent works.

![Three targets on one Fix note, each cable on its own port](https://raw.githubusercontent.com/nailr-dev/nailr/main/docs/img/cables.png)

| The agent at work | The next round lands |
| --- | --- |
| ![The working card docked under the companion](https://raw.githubusercontent.com/nailr-dev/nailr/main/docs/img/working.png) | ![Each pin gets a measured result](https://raw.githubusercontent.com/nailr-dev/nailr/main/docs/img/round-lands.png) |

![The review view: one result from both rounds in a wipe, the measured changes, and the agent's checked claims](https://raw.githubusercontent.com/nailr-dev/nailr/main/docs/img/review-view.png)

## Quick start

You need Node 20 or newer and Chrome, Edge or Brave. Nothing else to install:

```bash
npx @nailr/cli page.html            # or a dev server: npx @nailr/cli http://localhost:3000
npx @nailr/cli doctor               # check Node, the browser, skins and helpers
```

Install it once to type `nailr` (or the short `pin`) anywhere:

```bash
npm install -g @nailr/cli
nailr page.html --lint
```

From a clone: `npm install`, then `node pin.js examples/report.html --lint`.

Coming from Pin Quiver? Your `~/.pin-quiver` settings, `.pins` rounds and `pin.config.json` keep working: Nailr reads them while no new `~/.nailr`, `.nailr` or `nailr.config.json` exists.

Want to preview the UI without starting a server? Open `ui.html` directly in any browser for Demo Mode on Round 2.

## Core workflows

| Command | What it does |
| --- | --- |
| `nailr page.html --lint` | Capture and open with the 10-rule visual & accessibility audit. |
| `nailr http://localhost:3000 --live` | Open a real Chromium window (logins stick), navigate to any modal or state, press `Ctrl+Shift+S` to snap. |
| `U` / `P` in the tab | USE runs the live app (an address or an `.html` file) in Nailr's own browser, inside the tab: click, type, scroll, paste. PIN reads that exact state as the page, and your unsent notes move with their elements. |
| `MOTION` in the tab | In USE, set something off in your app (open a menu, a panel, a toast). `MOTION` plays that move side by side: as it is, faster, softer, shorter. Pick one, ask for more like it, or type the time and the travel. It becomes a Fix pin with the exact values. |
| `nailr page.html --wait` | Exit on Send and print structured `notes.md` straight back to the calling agent. |
| `nailr page.html --stay --lint` | Keep one live tab and warm browser pool across rounds (about 0.5s reloads). |
| `nailr page.html --watch --lint` | Auto-recapture and hot-reload Round N+1 whenever the file changes on disk. |
| `nailr --notify page.html "Editing header" --phase=editing --file=page.html:+18:-7` | Stream live agent progress, file diffs, and suggestions into the open `--stay` tab. |
| `nailr --reload page.html` | Trigger an instant warm re-capture in the open `--stay` tab. |
| `nailr --ask page.html "Navy or teal?" --pin=2 --choice=Navy --choice=Teal` | The agent asks you in the open tab and waits. Your answer prints to the agent. |
| `nailr tui [page.html]` | Open the 60fps `@json-render/tui` terminal mission control (pass `--spec` for machine-readable JSON). |
| `nailr init` | Scaffold a `nailr.config.json` in your repo root. |

## Use it from your coding agent

Nailr ships two agent skills in `.claude/skills/`. Claude Code picks them up when you work inside this repo. To use them in other projects, copy them to `~/.claude/skills/`.

- **`pin-review-loop`** teaches the agent the whole loop: open the page with `--stay`, read `notes.md`, obey Fix / Explain / Keep, stream progress with `--notify`, write `replies.json`, and `--reload` the next round in the same tab.
- **`pin-launch-check`** is a release gate. It runs `npm ci --dry-run`, `npm test`, `nailr doctor`, `npm run qa` and `npm run perf`, then gives a Ship or Hold verdict with the raw failing lines.

Other agents can follow the same steps. `notes.md` ends with the exact command to run when the agent is done.

### Or connect it as an MCP server

`nailr mcp` runs Nailr as an MCP server on stdin and stdout, so Claude Code, Cursor, Codex or any other MCP client runs the loop with tools instead of shell flags. It has no extra dependencies.

Setup for Claude Code (CLI, `.mcp.json` or plugin), Cursor, Codex, VS Code, Windsurf and other clients: [docs/mcp-setup.md](docs/mcp-setup.md).

```bash
claude mcp add nailr -- npx -y @nailr/cli mcp
```

Or in a project's `.mcp.json`:

```json
{ "mcpServers": { "nailr": { "command": "npx", "args": ["-y", "@nailr/cli", "mcp"] } } }
```

| Tool | What it does |
|---|---|
| `pin_open` | Opens a file or a local address in a `--stay` session, or reuses the one that is open. Returns the tab address and the round. |
| `pin_notes` | Returns the latest `notes.md`, then the paths of `pins.json`, `replies.json` and the runtime error log. `wait_seconds` waits for Send. |
| `pin_notify` | Shows a step, the phase, the pin and the changed files in the tab. |
| `pin_ask` | Asks one question in the tab and waits for the answer. |
| `pin_reload` | Loads the next round and returns how each pin measured (`FIXED`, `UNCHANGED`, `ANSWERED`, `HELD`, `BROKEN`), any claim the page contradicts, the changes no pin asked for, and runtime errors on the new page. |

The server is a thin adapter over the same bridge file and local routes as `--notify`, `--ask` and `--reload`. A session it starts keeps running after the agent exits, so the next run reuses it.

### What each pin tells the agent

The files are plain Markdown and JSON, so any agent can take part: see [the review format](https://github.com/nailr-dev/nailr/blob/main/docs/review-format.md).

Every pin block in `notes.md` stays at 1.5 KB or less. Beside the note, the element, its style and its picture, a block now carries:

- **Component and source:** the React, Vue, Svelte or Astro component. On a React 18 dev build it adds the file and line where the JSX was written (`SaveButton (src/components/SaveButton.jsx:42)`). On React 19 it adds the file. A production build has no such data, so nothing is added.
- **Tokens:** the CSS variables the element's rules read, such as `color var(--muted-foreground) · bg hsl(var(--card))`, so the agent changes the token and does not hard-code a value.
- **View:** the window width, the colour scheme and the theme the page was in, such as `390px wide · prefers-color-scheme light · theme data-theme="dark"`.
- **Runtime errors:** console errors, uncaught exceptions, failed requests and HTTP answers of 400 or more, seen while the page loaded or while you used it in USE mode. `notes.md` gets two lines (`1 TypeError, 1 HTTP 422 POST /api/save`), and the stacks and server answers go to `runtime.json` in the round folder. A page with no errors adds nothing. No headers are stored, and passwords, tokens and keys in addresses and bodies are blanked.

## Let Nailr start the agent

With `--stay`, Nailr can start Claude Code, Codex or Gemini CLI for you when you press Send. It starts nothing until you choose.

The first Send asks `Who fixes these notes?` and lists the agents found on this machine, plus `My own agent`, which copies the prompt for you to paste. Nailr saves the answer and does not ask again. When no agent is working on a sent round, the tab says so and offers to start one (`G`) or copy the prompt. The timer starts when the agent sends its first step.

To choose or change it by hand:

1. Run `nailr page.html --stay` in the folder of the project you want changed.
2. Click the companion in the top bar, or press `G`, to open the agent panel.
3. Pick the agent. Only agents found on your `PATH` can be picked.
4. Optional: set the model and the effort.
5. Turn on `Start the agent on Send`.
6. Pin the page and press Send. The button shows which agent it starts.

The agent then works in the folder where you ran `nailr`. Its steps show in the tab. If it is not sure about a pin, it asks you in the tab, and the pin turns amber. When it exits, the next round loads by itself. Its log is in `.nailr/<name>.agent.log`.

What the agent can do:

- Nailr starts only a fixed command for each agent (see `lib/agent.js`). Text from the page never becomes part of a command.
- Claude Code runs with `--permission-mode acceptEdits`. It can edit files in the folder. It can run shell commands only through `pin.js`.
- Codex and Gemini CLI commands come from their docs. They are not tested yet.

Rules: the agent panel also edits `DESIGN.md` in that folder. Each `- ` line is a rule, and `notes.md` tells the agent to read the file before it changes anything.

## After a round lands

- The agent's reply is one or two plain sentences. Its files, lines and values sit behind `Details` (`D`) in the note card and in the review view.
- Each earlier pin gets a measured result: `FIXED`, `ANSWERED`, `HELD`, `BROKEN` or `UNCHANGED`.
- **Done when.** `FIXED` only means something changed where the pin sits. When a Fix note says what done looks like in words the page can be measured against, the result is `PASS` or `FAIL` with the measured value. Write it in the note: `Raise the contrast to at least 4.5:1`, `font size at least 14px`, `max width 600px`, `padding to 16px`, `text colour #222`. The note card says `Done when: contrast at least 4.5:1` before you send, so you see what will be measured. `notes.md` gives the agent the same line, and `pin_reload` and `--reload --json` return the target, the measured value and whether it was met. Measured today: contrast, font size and weight, width, height, padding, margin, gap, corner radius, text colour and background, three targets a pin at most, on the first element under the pin. A note with no such wording is judged as before, and so is a target that cannot be measured (shown as `NOT MEASURED`).
- **Motion.** Two still pictures cannot show how something moves, so a pin about motion reads `CHECK` when the round lands. Switch to USE and set the move off again: Nailr measures its time, travel and curve, and the pin reads `PASS` or `FAIL`. It sees CSS transitions, CSS animations and `element.animate()`. It does not see motion that a script draws frame by frame, and it cannot replay a change of size, such as an accordion.
- Drift (`D`, when no reply with details is open) marks what changed outside the pins: restyled, new text, moved and deleted elements. A change beside a Fix pin is tagged with that pin ("New text · with R1·3") for you to look over; one away from every pin has no pin on its tag. Click a tag to ask for it to be put back. Keep pins stay strict: a changed Keep reads BROKEN.
- **Earned freedom.** The room the agent gets grows with the rules you save in Nailr (from a pin, or in the agent panel). They go in `DESIGN.md`. A rule written into that file any other way is still followed, but does not count, so an agent cannot give itself more room. With fewer than 5 saved rules it stays **on the pin**: a fix changes what its pin points at, and may adjust the spacing, alignment, size or colour of what sits right beside it when the note needs that. From 5 rules it may work **around the pin**: add, move or restyle what sits beside it when the note needs it. From 15 it has a **free hand**: it may also change other parts of the page that one of your rules covers, and must name the rule. The agent panel shows the level and how many rules open the next one. `notes.md` tells the agent what its room allows, not how more is earned.
- **Rules from what you repeat.** When you ask for the same thing on three different elements, on any page in the folder, `Plug in` in the waiting card offers it as a rule, in your own words or as the target you set. `Save as rule` writes it to `DESIGN.md`. Nothing is written before you click. The words must be the same, in any order. A re-pin, a note that Nailr filled in, a round that someone else sent and a wish that is already a rule do not count. Saving needs `--stay`.
- After a round lands, the review queue shows each result with the element before and after, and what changed in its style and text. `A` accepts, `R` re-pins, `J` skips. `Shift+A` accepts only the pins that measured `FIXED`, `PASS`, `ANSWERED` or `HELD`. It never accepts `UNCHANGED` or `BROKEN`, or a pin where the agent's claimed change does not match the page.
- The agent can give a style change as before and after in `replies.json`: `{"3": {"reply": "Darkened the label", "detail": "report.css:41, --label", "changes": {"color": ["#8a8a8a", "#222222"]}}}`. The queue checks each value against the page and shows `MATCHES`, `MEASURED <value>` or `NOT MEASURED`.
- Share (`E`) writes `.nailr/<name>.review.html`: one static file with every round, pin, reply and result. Pictures go in as WebP, about 5x smaller than PNG for pages with photos. Turn pictures off in the Share panel for a file of a few hundred KB. It loads nothing from the network, and Nailr never uploads it. You send it yourself. Last round's pins carry their evidence in the file: before and after crops, what changed, and the agent's claims with their checks.

## Check approved work in CI

What you approved can stop a later change from breaking it. `nailr check` measures your Keep pins and your Fix pins with a **Done when** target again, with no tab and no agent.

```bash
nailr check page.html --save        # write the approved pins that hold now to nailr.checks.json, then commit it
nailr check page.html               # measure them again
nailr check                         # every page in the file
```

It opens only what you name: a page key in the file that is a flag, a host or a path outside the folder is refused.

It prints one line per pin and exits `0` when all hold, `1` when one broke, `2` when it could not check (the page did not open, or answered with an error). A Keep reads `HELD` or `BROKEN`, a target reads `PASS` or `FAIL` with the measured value, and an element that is gone reads `MISSING`. `--json` prints the same as data.

A page saved from an address is stored by its path only (`/pricing`), so pins saved on `localhost` run on a preview deploy. You give the host:

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 22 }
- run: npx @nailr/cli check --base=${{ env.PREVIEW_URL }}
```

- Pictures are compared only on the kind of system they were saved on, because fonts draw differently elsewhere. A Keep saved on macOS and checked on Linux breaks when its text or measured style changed. When only its picture differs it reads `CHECK`: a person has to look. `CHECK` does not fail the run unless you add `--strict`.
- A Keep on one element also compares its text and measured style. A Keep drawn as an **area** has only a 16x16 picture of that area and the text of its main element, so a small change inside a chart can pass. Pin the numbers that matter one by one. Of a pin with several targets (Shift+Click), only the first is checked.
- A page has one width, the one it was saved at. Pins from rounds at another width are left out.
- Saving again never approves something that broke. It is listed, and the file keeps the pin as it was. To end a pin, follow it up in the tab, send, and save again, or remove its entry from the file.
- A query value in the address that looks like a secret (`token=`, `key=`, any value of 20 characters or more) is not saved. If the page needs it, check that page with its full address: `nailr check "$URL"`.
- The file holds each pin's note, the text and style of its element, and a 16x16 picture. Read it before you commit it to a public repo.

## What makes the engine different

- **Zero app edits, zero native packages:** Runs on your existing Chrome/Edge/Brave binary and pure-Node PNG pixel decoding (`lib/png.js`).
- **Warm browser pool + smart settle:** On a 1,500-element page with lint, a cold capture takes about `950ms` and a warm `--stay`/`--watch` reload about `450ms`, measured on an M-series Mac with Brave and 1s between rounds. `npm run perf` measures `examples/report.html` back to back on your own machine.
- **Visual `KEEP` invariants:** Every `Keep` pin stores a `16x16` unmarked RGB digest (`pix`) measured in Node. If the next round breaks a locked region visually or in text, Nailr raises a loud broken-Keep alarm.
- **Semantic pin anchoring:** Carried pins follow `exact text -> data-testid -> #id -> aria-label -> fuzzy Jaccard -> tag+class -> neighbors`, so pins stay attached even after copy rewrites.
- **Shift+Click multi-target pins:** Hold `Shift` and click multiple items to apply one note to all of them, with one cable per target and a single `notes.md` block.
- **10-rule audit + one-click Fix pins:** Flags `contrast`, `broken-img`, `font-fallback`, `pill-overload`, `overflow`, `tap-target`, `missing-alt`, `heading-skip`, `text-clip`, and `type-bloat`. Click any check or drift tag to drop a pre-filled Fix pin immediately.
- **Optical comparison:** Drag the full-page `Wipe` handle (`W`), hold `Space` to blink Round N-1, or toggle `Diff` (`X`) for instant pixel-difference scanning.

## Customizing Nailr

Run `npx @nailr/cli init` to create `nailr.config.json` (repo-level overrides `~/.nailr/config.json`):

```json
{
  "skin": "default",
  "width": 1100,
  "lint": true,
  "lintRules": { "disable": [] },
  "watch": false,
  "macros": [
    { "key": "tighten", "label": "Tighten spacing", "text": "Tighten vertical spacing here.", "kind": "fix" }
  ],
  "plugins": ["./scripts/my-pin-rule.js"]
}
```

### Custom skins (2 built-in + drop-in CSS)

Nailr ships with two token-symmetric skins (press `T` to switch):

- `default` (Obsidian)
- `alabaster` (Studio Paper)

Drop any `<name>.css` file into `~/.nailr/skins/` matching the CSS custom property contract in `skins/default.css`. The skin you pick is saved in `~/.nailr/prefs.json` and used on the next run.

### Custom JS lint plugins

Plugins named in a repo `nailr.config.json` (in the folder you run `nailr` from, or the reviewed file's folder) run only when you add `--plugins`, because a cloned repo can ship its own config. Plugins named in `~/.nailr/config.json` always run.

Export `{ name, run({ pages, route, target, width }) }` and return findings:

```js
module.exports = {
  name: 'no-lorem',
  run({ pages }) {
    const out = [];
    pages.forEach((pg, page) => {
      for (const b of pg.boxes) {
        if (/lorem ipsum/i.test(b.text)) {
          out.push({ page, x: b.x, y: b.y, w: b.w, h: b.h, rule: 'no-lorem', detail: 'Placeholder copy left on page', fix: 'Replace Lorem Ipsum with real copy.' });
        }
      }
    });
    return out;
  },
};
```

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `1` / `2` / `3` | Switch pin kind (`Fix` / `Explain` / `Keep`) |
| `Shift + Click` | Link extra elements to the active pin |
| `P` | Drop pin at center of viewport |
| `Enter` / `Cmd+Enter` | Save pin / Send review to agent |
| `/` | Open critique macros inside note editor |
| `Space` (hold) | Blink previous round cleanly |
| `W` / `X` | Toggle optical Wipe / Difference scan |
| `D` / `C` | Toggle Drift / Checks overlays |
| `J` / `K` / `A` / `F` | Next / prev note, Accept + next, Follow up |
| `T` / `N` / `H` / `?` | Cycle theme, Notes list, Round history, Shortcuts |
| `G` / `E` / `Shift + A` | Agent panel, Share, Accept all that passed |

## Testing & benchmarks

```bash
npm test      # Deterministic unit, engine, config, plugin, TUI, and server tests
npm run perf  # Cold vs warm capture, PNG decode, and diff throughput benchmarks
npm run qa    # 5-persona headless browser Launch-QA, A11y, motion, security preflight, and a check of what Send really posts
npm run motion  # Plays every moment (Send, working, a question, round lands, accept, share) and checks the frames
```

## License

MIT. See [LICENSE](LICENSE).

Built by Julian, and Maahir at [Kagaz](https://kagaz.page).
