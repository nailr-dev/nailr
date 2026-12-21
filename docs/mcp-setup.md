# Connect Nailr to your agent (MCP)

`nailr mcp` runs Nailr as an MCP server on stdin and stdout. Your coding agent then runs the review loop with five tools instead of shell flags. The server needs Node 24 or later and a Chrome, Edge or Brave browser. It has no other dependencies.

Every client below starts the same command:

```bash
npx -y @nailr/cli mcp
```

The server resolves a relative file path against the folder the client starts it in. Start the client in your project folder, or give the tools an absolute path.

## Claude Code

Use one of these three ways.

1. Add the server with the CLI:

   ```bash
   claude mcp add nailr -- npx -y @nailr/cli mcp
   ```

2. Or share it with the project. Put this in `.mcp.json` at the project root:

   ```json
   { "mcpServers": { "nailr": { "command": "npx", "args": ["-y", "@nailr/cli", "mcp"] } } }
   ```

3. Or install the plugin. It adds the server and the `pin-review-loop` skill, which teaches the agent the whole loop:

   ```bash
   claude plugin marketplace add nailr-dev/nailr
   claude plugin install nailr@nailr
   ```

## Cursor

Put this in `.cursor/mcp.json` in the project, or in `~/.cursor/mcp.json` for every project:

```json
{ "mcpServers": { "nailr": { "command": "npx", "args": ["-y", "@nailr/cli", "mcp"] } } }
```

## Codex CLI

Add the server with the CLI:

```bash
codex mcp add nailr -- npx -y @nailr/cli mcp
```

Or put this in `~/.codex/config.toml`:

```toml
[mcp_servers.nailr]
command = "npx"
args = ["-y", "@nailr/cli", "mcp"]
```

## VS Code

Put this in `.vscode/mcp.json`. VS Code uses `servers`, not `mcpServers`:

```json
{ "servers": { "nailr": { "type": "stdio", "command": "npx", "args": ["-y", "@nailr/cli", "mcp"] } } }
```

## Windsurf

Put this in `~/.codeium/windsurf/mcp_config.json`:

```json
{ "mcpServers": { "nailr": { "command": "npx", "args": ["-y", "@nailr/cli", "mcp"] } } }
```

## Other MCP clients

Any client that starts a stdio server works. Set the command to `npx` and the arguments to `-y @nailr/cli mcp`. The server reads one JSON-RPC message per line and writes one per line.

## The tools

| Tool | What it does |
|---|---|
| `pin_open` | Opens a file or a local address in a `--stay` session, or reuses the open one. Returns the tab address and the round. |
| `pin_notes` | Returns the latest `notes.md` and the paths of `pins.json`, `replies.json` and the runtime error log. `wait_seconds` waits for Send. |
| `pin_notify` | Shows a step, the phase, the pin and the changed files in the reviewer's tab. |
| `pin_ask` | Asks the reviewer one question in the tab and waits for the answer. |
| `pin_reload` | Loads the next round and returns how each pin measured: `FIXED`, `UNCHANGED`, `ANSWERED`, `HELD` or `BROKEN`, and `PASS` or `FAIL` with the measured value for a pin whose note set a "Done when" target. |

A reply in `replies.json` is 1 or 2 plain sentences. Files, lines and values go in `detail`: `{"1": {"reply": "Darkened the label", "detail": "styles.css line 12"}}`.

The loop: `pin_open`, then `pin_notes` with `wait_seconds`, then fix each pin and write `replies.json`, then `pin_reload`.

## Check that it works

Run this in a terminal:

```bash
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}' | npx -y @nailr/cli mcp
```

The server prints one line with `"serverInfo":{"name":"nailr"` and then exits. If no line comes back, run `npx -y @nailr/cli doctor`.
