# Pin Quiver: Phase 2 Research Dossier

## Phase 1 Summary (Locked)
- **Primary goal:** Free, open-source developer/design tool built to spread widely as a portfolio & brand piece (optional Pro/team layer later).
- **Primary user (pushback applied):** While useful to many roles, v1 must win **AI-first builders and designers** (Claude Code, Cursor, Codex users) first — they install CLIs via `npx`, star repos, and share demos.
- **Core pain:** Generic AI output, agents ignoring rules, and **bad taste** — not just functional bugs.
- **Product bar:** Fast, light, zero-friction setup, standout UX/brand identity (customizable skins/motion), smart rule suggestions, and a path to shareable agent rule packs.
- **Scope pushback:** Building two separate stacks ("minimized" + "full-stack") AND a hosted community marketplace in v1 will dilute quality and slow launch. Ship **one fast CLI core + standout UI** with portable markdown rule packs (`DESIGN.md` / `.pins/rules.md`) that work on GitHub before any hosted marketplace.

---

## 1. Two Adjacent Waves Nobody Has Connected

### Wave A: Visual-to-Agent Feedback Tools
- **React Grab** ([aidenybai/react-grab](https://github.com/aidenybai/react-grab), 7.7k+ ★, MIT): `⌘C` on a live React element copies its component stack + file/line to clipboard. Spread virally because it solved one painful friction ("stop grepping for the button") in a 5-second demo GIF. *Limitation:* single-shot pointer, React-only, no rounds, no taste memory.
- **Agentation** ([benjitaylor/agentation](https://github.com/benjitaylor/agentation), 5.6k+ ★, non-compete license): Live DOM overlay + structured markdown + `agentation-mcp`. *Limitations:* web-only (no PDFs, docs, or images), React 19/Next 16 component detection breaks ([#60](https://github.com/benjitaylor/agentation/issues/60), [#225](https://github.com/benjitaylor/agentation/issues/225)), overlay hit-testing/drift bugs ([#178](https://github.com/benjitaylor/agentation/issues/178), [#183](https://github.com/benjitaylor/agentation/issues/183)), no reference image attachments ([#120](https://github.com/benjitaylor/agentation/issues/120)), zero taste/rule learning.
- **Stagewise** ([stagewise-io/stagewise](https://github.com/stagewise-io/stagewise), 6.8k+ ★, AGPL): Abandoned its browser toolbar (`@stagewise/toolbar`) because browser-proxy-to-IDE glue broke on CORS/dropouts; pivoted to a heavy Electron IDE.
- **Vercel Toolbar** ([vercel.com](https://vercel.com)): `vercel comments --format json` + MCP tools + CMS Edit Mode. *Limitation:* locked to Vercel preview deployments.
- **MarkUp.io / Pastel** ([markup.io](https://markup.io), [usepastel.com](https://usepastel.com)): Multi-format client pinning (sites, PDFs, images). *Limitations:* paid SaaS, proxy breaks SPAs/auth, zero code or AI agent integration.

### Wave B: Agent Taste & Design Rule Ecosystems (`DESIGN.md`)
- **`DESIGN.md` standard:** Plain-text markdown files at repo root defining visual theme, color roles, typography, component states, and do's/don'ts. LLMs follow markdown specs far better than Figma JSON or raw CSS dumps.
- **`awesome-design-md`** (`VoltAgent/awesome-design-md`) & **`cursor.directory`:** Exploded because developers are desperate to escape "default AI slop" (generic purple gradients, Inter font, pill tags, boxed cards). Developers copy-paste reverse-engineered `DESIGN.md` files (Stripe, Linear, Vercel, Cursor) into their repo and hook them via `.cursor/rules` or `CLAUDE.md`.
- **What fails today in Wave B:**
  1. Static `DESIGN.md` files are **write-only** — there is no visual check showing where the agent broke a rule.
  2. Nobody extracts **personal taste** from actual review sessions; users either copy someone else's brand (Stripe/Linear) or hand-write rules in markdown after getting annoyed ten times.
  3. Feedback dies in chat history — fixing "too much padding, kill the eyebrow label" on Tuesday does not stop the agent from doing it again on Wednesday.

---

## 2. What Killed Earlier Visual Review Tools (Failure Modes)
1. **Setup tax:** Requiring an app-code snippet, Vite plugin, or browser extension kills adoption for non-web artifacts and adds maintenance every framework release.
2. **Overlay fragility:** Injecting UI into a live page fights z-index, portals, popovers, disabled buttons, and responsive resizes (documented in Agentation's open issue tracker and Stagewise's toolbar deprecation).
3. **One-way fire-and-forget:** Tools that stop at Round 1 force the human to manually re-inspect every fix and never catch regressions on untouched areas.
4. **Generic dev-tool aesthetics:** Tools that look like default Tailwind/shadcn dashboards fail to stand out in a crowded GitHub/X launch feed — whereas opinionated, tactile craft (Raycast, Linear, Benji Taylor's own Agentation demo) drives organic sharing.

---

## 3. Distribution Reality (Open-Source Portfolio Launch)
How tools in this exact niche hit 5k–8k GitHub stars:
1. **Zero-friction try-it command:** `npx pin-quiver <file|url>` works in under 10 seconds with zero account and zero edits to the user's app.
2. **One unmistakable 15-second demo:** Show a visual review round where a human pins generic AI slop, pastes a reference, hits Send, and Round 2 shows before/after proof + an auto-caught `KEEP` violation + a newly minted `DESIGN.md` rule.
3. **Shareable artifacts that spread organically:** Exportable **Taste Packs** (markdown `DESIGN.md` + visual pin examples) and customizable UI skins give builders a reason to post their setups on X/GitHub.

---

## 4. Synthesis: What a Category-Defining v1 of Pin Quiver Must Be

Pin Quiver should NOT compete as "another React DOM picker." Its category-defining position is:

> **The Taste-Compiling Visual Review Loop for AI Agents.**

1. **Universal & zero-install:** Pin any output an agent makes (localhost app, HTML, Markdown, PDF, Word, image) via one command, plus `--live` persistent Chrome for logins/modals.
2. **Round-1 fix precision:** Every pin sends searchable CSS classes, computed styles, passive component hints, and optional pasted reference images so agents fix it on the first try.
3. **Trustworthy multi-round proof:** Round 2 proves what changed visually (`16×16` unmarked `pix` digest + side-by-side before/after), carries open pins and `KEEP` invariants across rounds, and highlights **unrequested changes** the agent sneaked in.
4. **Taste compilation (the real moat):** Turn repeated `FIX` and `KEEP AS IS` pins into concrete, evidence-backed rules for the project's `DESIGN.md` (and shareable community rule packs in plain markdown, zero backend required in v1).
5. **Unmistakable craft & customizability:** A sharp, non-generic visual identity with swap-able skins and purposeful motion — built to be demoed and remembered.
