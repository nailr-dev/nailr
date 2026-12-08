# Pin Quiver: Phase 5 — Technical Architecture & Build Brief

**Goal:** Turn Pin Quiver into a zero-install, cross-platform **Taste-Compiling Visual Review Loop for AI Agents**, while keeping the engine cleanly separated from the UI so Julian can cherry-pick core upgrades onto `main` independently of Maahir's Phase 2 UI/brand overhaul.

---

## 1. Tech Stack & Rationale

| Layer | Choice | Why | Rejected alternatives |
|---|---|---|---|
| **Runtime & CLI** | Node.js (>= 20), CommonJS/ESM zero-build | Instant `npx pin-quiver`, zero compile step, matches existing `pin.js`. | TypeScript build pipeline / Bun-only (adds setup/runtime friction). |
| **Snapshot Engine** | `playwright-core` with channel fallback (`chrome` -> `msedge` -> `PIN_CHROME_PATH`) | Zero 300MB Chromium download on `npx`; works across macOS/Windows/Linux. | Full `playwright` (huge install), Chrome extension (reintroduces overlay bugs). |
| **PDF Rendering** | **v1.0:** Keep `pdf.py` if `.venv` exists, **add zero-Python fallback** using `pdfjs-dist` inside Playwright Chrome | Removes the macOS-only Python `.venv` blocker for `npx` users without native `node-canvas` C++ compilation bugs. | `canvas` npm package (native binary breakage across Node versions). |
| **Markdown** | `marked` (already in `package.json`) | Fast, zero-dep, already proven in `pin.js`. | Heavy AST stacks. |
| **Frontend UI** | Single-file `ui.html` (vanilla JS + CSS custom-property skin seam) | Zero bundler, instant load, trivial to swap or theme via `~/.pin-quiver/skins/*.css`. | React/Vite frontend for v1 (adds build step and slows iteration; revisit only for v2 Companion). |
| **Visual Diff / `KEEP` Proof** | `16×16` unmarked RGB patch (`pix`, ~20 lines vanilla canvas JS) + box-rect/CSS diff | Works uniformly on PDFs, PNGs, HTML, and `localhost`; catches hue, contrast, and spacing breaks that grayscale dHash misses. | Grayscale dHash (misses color changes), Resemble.js (heavy). |
| **Framework Hints** | 10-line passive reader inside `page.evaluate()` (React `__reactFiber$` walk inspired by `bippy`, Vue `__vueParentComponent`, Svelte `__svelte_meta`, Astro `data-astro-source-file`) | Zero dependencies, fails closed to `""`, survives React 19 (reads component names, not removed `_debugSource`). | Bundling `bippy` or Babel/sourcemap plugins (maintenance treadmill). |

---

## 2. Module Layout (Engine / UI Decoupling)

Keeping pure logic in `lib/` lets Julian cherry-pick engine improvements without touching `ui.html`, and lets our deterministic test harness (`bench/`) unit-test every core function in milliseconds:

```text
pin-quiver/
├── pin.js                 # Thin CLI arg parser, HTTP server, lifecycle (~220 lines)
├── lib/
│   ├── capture.js         # Playwright render, channel fallback, --live mode, DOM/CSS/component extraction, PDF fallback
│   ├── diff.js            # Style-aware round hash, carry() fuzzy anchoring, pix visual diff, unrequested-change radar, open-pin & KEEP ledger
│   ├── format.js          # notes.md generator, replies.json validator, Taste Compiler (Pin -> DESIGN.md rule formatter)
│   └── platform.js        # Cross-platform open browser, clipboard read/write (macOS/Linux/Windows)
├── ui.html                # Phase 2 overhauled UI (reads tokens from skin CSS, optical wipe/loupe, `/` macros, opt-in lint toggle)
├── skins/                 # Built-in skin CSS files (default.css + alternate.css); user overrides in ~/.pin-quiver/skins/
├── macros.json            # Default `/` taste critique macros; user overrides in ~/.pin-quiver/macros.json
├── pdf.py                 # Existing pypdfium2 fast path (optional when Python venv present)
└── bench/
    ├── run.js             # Fast zero-LLM deterministic test runner (<5s)
    └── fixtures/          # Seeded HTML/MD/image fixtures for carry(), pix KEEP, style-hash, unrequested-change radar
```

---

## 3. Data Contracts & File Schemas

### A. Per-project storage (`.pins/`)
```text
.pins/
├── <name>.draft.json                  # Auto-saved unsent draft (references uploaded ref image filenames, never raw base64)
├── <name>.refs/                       # Uploaded reference images for drafts (moved/copied into round dir on save)
├── suggested-rules.md                 # Optional staging queue for Taste Compiler rules
└── <name>-<ISO-timestamp>/
    ├── notes.md                       # Agent-readable instructions (<= 1.5 KB per pin)
    ├── pins.json                      # Machine-readable round state (schema v2)
    ├── replies.json                   # Agent-written replies: {"1": "...", "overall": "..."}
    ├── marked-page-1.png              # Annotated sheet
    ├── pin-1.png                      # Marked close-up crop
    └── pin-1-ref.png                  # Optional reviewer-pasted reference image
```

### B. `pins.json` (Schema v2 — Backward-Compatible with v1)
```json
{
  "schema": 2,
  "round": 2,
  "target": "http://localhost:3000/settings",
  "route": "/settings",
  "live": false,
  "hash": "sha1(boxes text + rects + primary css + page pixel digest)",
  "overall": "Tighten spacing across the whole form.",
  "boxes": [
    { "page": 0, "x": 0.12, "y": 0.08, "w": 0.14, "h": 0.04, "sum": 192837, "cssHash": "a1b2c3" }
  ],
  "pins": [
    {
      "n": 1,
      "id": "r1-p1",
      "originRound": 1,
      "page": 0,
      "kind": "fix",
      "status": "open",
      "note": "Too small and looks generic.",
      "ref": "pin-1-ref.png",
      "saveRule": false,
      "x": 0.12, "y": 0.08, "w": 0.14, "h": 0.04,
      "pix": [/* 16x16x3 quantized uint8 RGB array (768 ints, ~2KB) of unmarked crop */],
      "element": {
        "tag": "button",
        "cls": "btn btn-primary px-4 py-2 rounded-full",
        "attrs": { "data-testid": "save-btn", "role": null, "aria-label": null },
        "component": "SettingsPage > BillingCard > SaveButton",
        "css": {
          "font": "14px/600 Inter",
          "color": "#ffffff",
          "bg": "#2563eb",
          "pad": "8px 16px",
          "radius": "9999px",
          "size": "96x36"
        }
      },
      "anchor": {
        "text": "Save changes",
        "sum": 192837,
        "cls": "btn btn-primary px-4 py-2 rounded-full",
        "tag": "button",
        "fx": 0.5, "fy": 0.5,
        "prev": "Billing email",
        "next": "Cancel"
      }
    }
  ]
}
```
- **Open-pin ledger:** On Round N, `diff.js` collects: (1) all pins from Round N-1 not marked `accepted` or `followed_up`, plus (2) all `keep` pins from any prior round not explicitly deleted (`status: "locked"`). None vanish silently in Round 3.
- **Unrequested-change radar:** `diff.js` compares `last.boxes` against current `pages[].boxes` (rect delta > 8px, `sum` change, or `cssHash` change) and filters out boxes already covered by a Round N-1 `fix` pin. Remaining changed rects return to `ui.html` as `unrequested: [{ page, x, y, w, h, kind: "text"|"style"|"moved" }]`.

### C. `notes.md` Pin Block (What the Agent Sees)
```markdown
## Pin 1: FIX

Note: Too small and looks generic.

- Element: `<button.btn.btn-primary.px-4.py-2.rounded-full>` data-testid="save-btn"
- Component: `SettingsPage > BillingCard > SaveButton` (route `/settings`)
- Style: 14px/600 Inter · #ffffff on #2563eb · pad 8px 16px · radius 9999px · 96×36
- Under the pin: "Save changes"
- Reference: pin-1-ref.png (the reviewer wants it to look like this)
- Position: area at 12% across, 8% down
- Picture: pin-1.png (whole page: marked-page-1.png)
```
- Guardrail: stays <= 1.5 KB per pin.

### D. Taste Compiler Output (`DESIGN.md` Rule Block)
When a user clicks **"Save as rule"** on a `KEEP` or `FIX` pin and approves it, `lib/rules.js` appends to the chosen target (`./DESIGN.md` or `.pins/suggested-rules.md`):
```markdown
- **[KEEP · 2026-12-09]** `SettingsPage > BillingCard > SaveButton`: Keep 14px/600 Inter, `#ffffff` on `#2563eb`, `pad 8px 16px`, sharp radius. *(Source: `.pins/<round>/pin-1.png`)*
```

### E. Opt-in Anti-Slop Lint (Default OFF)
Toggled via a UI switch or `--lint` flag. Runs 5 deterministic checks in `capture.js` (zero LLM cost):
1. Low text/background WCAG contrast (< 4.5:1 normal, < 3:1 large).
2. Broken images (`naturalWidth === 0`).
3. Pill-tag overload (> 6 `border-radius >= 999px` badges on one screen).
4. Missing custom font (computed `fontFamily` fell back to `Times` / `Arial`).
5. Horizontal overflow (`scrollWidth > innerWidth`).
Returned as `lint: [{ page, x, y, w, h, rule, detail }]` and shown only when toggled ON.

---

## 4. Local HTTP API Surface (`127.0.0.1:<ephemeral>`)

All routes except `/favicon.ico`, `/fonts/*`, and `/skins/*` require the random 128-bit `?t=<token>` query param and strict `Host: 127.0.0.1:<port>` check.

| Method & Route | Purpose |
|---|---|
| `GET /` | Serves `ui.html`. |
| `GET /info` | Returns round metadata, pages/boxes, draft, `last` pins (with `reply`, `visualChanged`, `textChanged`, `keepBroken`), `unrequested` rects, `lint` suggestions, `replyWarning`, available `skins`, and `macros`. |
| `GET /page/:i` | Serves current round's page image. |
| `GET /old/:n` | Serves last round's `pin-N.png` (for Round-2 optical before/after wipe/loupe). |
| `GET /ref/:file` | Serves an uploaded reference image thumbnail. |
| `GET /skins/:name.css` | Serves built-in or `~/.pin-quiver/skins/:name.css`. |
| `POST /ref` | Uploads a pasted reference PNG once, returns `{ file }`, avoiding megabyte `/draft` posts on every keystroke. |
| `POST /draft` | Auto-saves current pins, overall note, and Round-2 states. |
| `POST /rule` | Appends an approved Taste Compiler rule to `DESIGN.md` or `.pins/suggested-rules.md`. |
| `POST /save` | Writes round folder (`notes.md`, `pins.json`, crops, marked pages), prints `notes.md` on `--wait`, exits cleanly. |
| `POST /bye` | 4-second grace timer on tab close so a waiting agent never hangs. |

---

## 5. `--live` Headed Capture & Safety Lifecycle

1. Uses `chromium.launchPersistentContext(path.join(os.homedir(), '.pin-quiver', 'chrome'), { headless: false, channel })`.
2. **Lock safety:** If Chrome throws a `SingletonLock` / profile-in-use error, fails with a clear message telling the user to close the other Pin Quiver capture window (or retry with `--fresh-profile`).
3. **In-page trigger (works with no TTY under `--wait`):** `page.exposeBinding('pinSnap', ...)` + `page.addInitScript` injects a tiny corner **"Snap for Pin Quiver (`Ctrl+Shift+S`)"** pill. Clicking it hides the pill, captures `page.url()` + viewport-relative `getBoundingClientRect()` (NO `scrollY` offset) + viewport screenshot (preserving `position: fixed` modals/popovers), and closes the capture window.
4. **Round-2 continuity:** `again` preserves `--live` and `--width`, and `pins.json` records `route` (`new URL(page.url()).pathname`) so Round 2 and `notes.md` stay aligned.

---

## 6. v1.5 / v2 Extension Seams & Ecosystem Moat (Zero Cost Today, Ready Tomorrow)

- **Pluggable Judge Layer (Phase 1.5, default OFF):** Optional `~/.pin-quiver/judge.json` or `--judge` hook that connects any vision/decision model (e.g., Jev, Claude, Gemini, Ollama) with a tunable rules/rubric file. Plugs straight into `lint[]` (pre-review taste suggestions) and Round-2 verification (catching fixes that technically passed but still fail taste) without requiring an API key for default `npx` users.
- **Tool / Skill Recommendation Hints (Phase 1.5 / v2):** Optional community-extensible `~/.pin-quiver/tools.json` manifest mapping pin intents (e.g., image generation/replacement -> Nano Banana, animation polish -> motion skills, custom typography -> font tools) so `notes.md` can suggest the right specialized engine, API, or skill when a pin needs more than a CSS edit.
- **Community Contribution & Taste Pack Registry (`pin pack add`):** `~/.pin-quiver/skins/*.css`, `~/.pin-quiver/macros.json`, `tools.json`, and `DESIGN.md` are plain files. Anyone can publish or PR skins, critique macros, judge rubrics, and taste rule packs on GitHub.
- **ADE-Native Integration Contract (T3 Code, Claude Code, Cursor, Codex):** `pins.json` (`schema: 2`), `replies.json`, and `--wait` (plus v2 `POST /reload` + SSE/WebSocket live updates in the same tab) form a clean, open, versioned protocol so ADEs and coding harnesses can build native Pin Quiver support directly.
- **Native / iOS Companion & Pro Sync (v2/v3, feedback-driven):** All round data is self-contained inside `.pins/<round>/` with versioned `schema: 2` JSON — any native wrapper or sync client reads the exact same folder.

---

## 7. Phased Build Plan & Verification Gates

- **Phase 1A (Foundation + Harness):** `npm install`, create `lib/` split + `bench/run.js` deterministic test suite (baseline on v0.4).
- **Phase 1B (Core Loop Correctness):** Style-aware round hash, open-pin ledger + persistent `KEEP` invariants, `16×16` `pix` visual diff, unrequested-change radar, `replies.json` validator. *Gate: `bench/run.js` 100% green.*
- **Phase 1C (Round-1 Precision & Coverage):** Searchable element context (`cls`, `attrs`, computed `css`), 10-line passive component/route hints, opt-in 5-rule `--lint`, `/ref` image paste endpoint, `--live` persistent Chrome capture, Taste Compiler (`/rule`), cross-platform `platform.js`, zero-Python PDF fallback. *Gate: `bench/run.js` + live smoke test + Opus code review.*
- **Phase 2 (UI, UX & Brand Overhaul):** Run Maahir's `design` skill (`ref.mjs` from `~/Code/design/refs/`) + `variate` (3–4 radically distinct, non-generic visual directions) to rebuild `ui.html` with the Optical Before/After Wipe, `/` Critique Macros, Unrequested-Change X-Ray toggle, Taste Compiler rule promotion, and tokenized Skin/Motion seam. *Gate: desktop + mobile visual check, slop-list audit, Opus review.*
