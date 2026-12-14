---
name: pin-launch-check
description: Pre-release check for Nailr. Runs the lockfile, unit, doctor, perf and 5-persona Launch-QA suites, reads the raw output, and gives a ship or hold verdict with the failing lines. Use before a push, a release, a "fresh version", or on "launch check", "is nailr ready", "run the QA". Light: no subagents. For a real first-time-user walk with browser personas, suggest the global launch-qa skill instead (heavy, ask first).
---

# Nailr launch check

Run this on the Claude side, never in a Neon thread. Neon's `neon-budget` hook blocks `npm run qa` and `perf` anyway.

## 1. Run the suites

Run from the repo root. Run them one at a time, so you know which one failed.

```bash
git status --short && git log --oneline -1
npm ci --dry-run            # expect exit 0 (lockfile in sync)
npm test                    # expect "N passed, 0 failed, 0 skipped"
node pin.js doctor --json   # expect "ok": true, a browser path, 2 skins, "tui": true
npm run qa                  # expect "10/10 passed, 0 failed"
npm run motion              # expect "N/N passed, 0 failed" (count in CLAUDE.md VERIFY)
npm run perf                # numbers only, no pass/fail
```

The expected test count is in `CLAUDE.md` under VERIFY. If the count dropped, a test was deleted. Report that as a failure.

## 2. Check what the suites do not cover

- Open `ui.html` from disk with `lib/capture.js` `launchBrowser({headless:true})`. Expect Demo Mode on Round 2 and 0 `pageerror` or console errors.
- Check the same page at 390px wide. Expect `scrollWidth - innerWidth === 0`.
- Compare the warm reload in `npm run perf` with the last number in `CLAUDE.md`. More than 1.5 times slower is a regression.
- Diff since the last release tag, or the last push: `git diff --stat origin/main..HEAD`. Every changed file in `lib/` needs a test in `bench/run.js` that touches it.

## 3. Report

Give one verdict line first: **Ship** or **Hold**.

Then give a table: command, result, expected. Quote the raw failing lines, not a summary of them. Put perf numbers next to the last recorded ones.

Do not fix anything in this skill. List the fixes and ask, because the user's global §2 needs a yes before source edits.

## When to go further

- A UI or onboarding change shipped: suggest the global `launch-qa` skill. It walks 5 browser personas through first use. It is heavy (5+ Sonnet subagents). State the cost and wait for a yes.
- A diff in `pin.js` server routes or in `lib/config.js` plugin loading: suggest `/security-review`.
