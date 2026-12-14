# Nailr plugin for Claude Code

This plugin adds two things to Claude Code:

- The `pin-review-loop` skill. It teaches the agent the review loop: open the page, read the pins, fix, reply, reload.
- The `nailr` MCP server (`npx -y @nailr/cli mcp`) with five tools: `pin_open`, `pin_notes`, `pin_notify`, `pin_ask`, `pin_reload`.

Install it:

```bash
claude plugin marketplace add nailr-dev/nailr
claude plugin install nailr@nailr
```

The skill here is a copy of `.claude/skills/pin-review-loop/SKILL.md` at the repo root. Edit both together: `npm test` fails when they differ.

Setup for other agents: [docs/mcp-setup.md](../docs/mcp-setup.md).
