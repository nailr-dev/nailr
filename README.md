# Pin Quiver

Point at what is wrong on a rendered page, write one short note, and hand your coding agent a grounded, verifiable spec without touching your app's source code.

Pin Quiver captures local files, dev servers, PDFs, Markdown, CSVs, and images using your already-installed browser (Chrome, Edge, or Brave). It opens a fast local review workbench where you drop **Fix**, **Explain**, and **Keep** pins, compare rounds optically, catch unrequested changes, and stream live progress back while your agent works.

## Quick start

```bash
npm install
node pin.js examples/report.html --lint
```

Check your local environment anytime:

```bash
node pin.js doctor
```

Want to preview the UI without starting a server? Open `ui.html` directly in any browser for Demo Mode on Round 2.

## Core workflows

| Command | What it does |
| --- | --- |
| `pin page.html --lint` | Capture and open with the 10-rule visual & accessibility audit. |
| `pin http://localhost:3000 --live` | Open a real Chromium window (logins stick), navigate to any modal or state, press `Ctrl+Shift+S` to snap. |
| `pin page.html --wait` | Exit on Send and print structured `notes.md` straight back to the calling agent. |
| `pin page.html --stay --lint` | Keep one live tab and warm browser pool across rounds (`~250ms` reloads). |
| `pin page.html --watch --lint` | Auto-recapture and hot-reload Round N+1 whenever the file changes on disk. |
| `pin --notify page.html "Editing header" --phase=editing --file=page.html:+18:-7` | Stream live agent progress, file diffs, and suggestions into the open `--stay` tab. |
| `pin --reload page.html` | Trigger an instant warm re-capture in the open `--stay` tab. |
| `pin tui [page.html]` | Open the 60fps `@json-render/tui` terminal mission control (pass `--spec` for machine-readable JSON). |
| `pin init` | Scaffold a `pin.config.json` in your repo root. |

## Use it from your coding agent

Pin Quiver ships two agent skills in `.claude/skills/`. Claude Code picks them up when you work inside this repo. To use them in other projects, copy them to `~/.claude/skills/`.

- **`pin-review-loop`** teaches the agent the whole loop: open the page with `--stay`, read `notes.md`, obey Fix / Explain / Keep, stream progress with `--notify`, write `replies.json`, and `--reload` the next round in the same tab.
- **`pin-launch-check`** is a release gate. It runs `npm ci --dry-run`, `npm test`, `pin doctor`, `npm run qa` and `npm run perf`, then gives a Ship or Hold verdict with the raw failing lines.

Other agents can follow the same steps. `notes.md` ends with the exact command to run when the agent is done.

## What makes the engine different

- **Zero app edits, zero native packages:** Runs on your existing Chrome/Edge/Brave binary and pure-Node PNG pixel decoding (`lib/png.js`).
- **Warm browser pool + smart settle:** Cold capture with lint in about `970ms`, warm `--stay`/`--watch` reload in about `260ms` (`3.7x` faster), measured on an M-series Mac with `npm run perf`.
- **Visual `KEEP` invariants:** Every `Keep` pin stores a `16x16` unmarked RGB digest (`pix`) measured in Node. If the next round breaks a locked region visually or in text, Pin Quiver raises a loud broken-Keep alarm.
- **Semantic pin anchoring:** Carried pins follow `exact text -> data-testid -> #id -> aria-label -> fuzzy Jaccard -> tag+class -> neighbors`, so pins stay attached even after copy rewrites.
- **Shift+Click multi-target pins:** Hold `Shift` and click multiple items to apply one note across all of them with CAD leader lines and a single `notes.md` block.
- **10-rule audit + one-click Fix pins:** Flags `contrast`, `broken-img`, `font-fallback`, `pill-overload`, `overflow`, `tap-target`, `missing-alt`, `heading-skip`, `text-clip`, and `type-bloat`. Click any check or drift tag to drop a pre-filled Fix pin immediately.
- **Optical comparison:** Drag the full-page `Wipe` handle (`W`), hold `Space` to blink Round N-1, or toggle `Diff` (`X`) for instant pixel-difference scanning.

## Customizing Pin Quiver

Run `node pin.js init` to create `pin.config.json` (repo-level overrides `~/.pin-quiver/config.json`):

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

### Custom skins (4 built-in + drop-in CSS)

Pin Quiver ships with four token-symmetric skins (press `T` to cycle):

- `default` (Obsidian)
- `alabaster` (Studio Paper)
- `blueprint` (Drafting Cobalt)
- `editorial` (Editorial Vellum)

Drop any `<name>.css` file into `~/.pin-quiver/skins/` matching the CSS custom property contract in `skins/default.css`. The live 3D Bayer dither orb reads `--orb-bg` automatically and adapts to light or dark skins with zero JS changes.

### Custom JS lint plugins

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

## Testing & benchmarks

```bash
npm test      # Deterministic unit, engine, config, plugin, TUI, and server tests
npm run perf  # Cold vs warm capture, PNG decode, and diff throughput benchmarks
npm run qa    # 5-persona headless browser Launch-QA, A11y, motion, and security preflight
```

## License

MIT. See [LICENSE](LICENSE).
