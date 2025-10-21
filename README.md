# Chat → Snowflake (MCP) → Artifacts

An MVP local web app that streams chat-style prompts to a Snowflake Model Context Protocol (MCP) adapter, turns read-only SQL into Vega-Lite charts and tables, and renders everything in a modern React UI.

## Features

- **Secure API gateway** – Express server enforces read-only SQL, adds safe `LIMIT` defaults, and exposes `/api/chat` plus `/api/mcp/snowflake`.
- **Pluggable MCP client** – Drop in your Snowflake MCP executor or rely on the in-memory stub for local demos.
- **Modern React UI** – Vite + Tailwind layout with a chat panel on the left and artifact viewer on the right.
- **Artifact rendering** – Vega-Lite charts and tabular fallbacks with inline data only.
- **Test coverage** – Vitest unit tests for SQL guards and artifact rendering contract.

## Getting Started

1. Install dependencies (pnpm recommended):
   ```bash
   pnpm install
   ```
2. Copy the environment template and fill in credentials:
   ```bash
   cp .env.example .env
   ```
   - `OPENAI_API_KEY` (optional) unlocks LLM summarisation via OpenAI Responses API.
   - `OPENAI_MODEL` chooses which OpenAI Responses model to call (defaults to `gpt-4.1-mini`).
   - `MCP_CONFIG_PATH` should point to a JSON file describing how to load your Snowflake MCP adapter.
3. Start development servers (Vite on 5173, Express on 8787):
   ```bash
   pnpm dev
   ```
4. Build for production:
   ```bash
   pnpm build
   ```
5. Serve the compiled bundle:
   ```bash
   pnpm start
   ```

## Configuration Notes

- MCP config JSON can include an `adapterModule` and optional `executeMethod`. The module must export a factory that returns an async `(sql) => { columns, rows }` function. Absent this, the server falls back to a deterministic stub dataset.
- Only `SELECT`/`WITH` statements are allowed. The server automatically applies `LIMIT 500` when missing.
- CORS is restricted to `http://localhost:5173` for POST requests.

### Wiring your Snowflake MCP server

1. Start from the provided scaffold: `mcp/snowflake-adapter.example.json`. Copy it somewhere stable (or reuse it directly) and tweak the `args` to match how you launch `snowflake-labs-mcp`.
   ```json
   {
     "adapterModule": "../server/mcp/snowflakeAdapter.ts",
     "options": {
       "command": "uvx",
       "args": [
         "snowflake-labs-mcp",
         "--service-config-file",
         "/Users/<you>/.mcp/tools_config.yaml",
         "--connection-name",
         "hwhi_mcp_test",
         "--authenticator",
         "externalbrowser"
       ],
       "toolName": "snowflake_sql"
     }
   }
   ```
   - When you later run `pnpm build && pnpm start`, point `adapterModule` to the emitted JS (`../dist-server/mcp/snowflakeAdapter.js`).
2. Set `MCP_CONFIG_PATH` in `.env` to the absolute or relative path of that JSON file.
3. Ensure your Snowflake CLI connection (`~/.snowflake/connections.toml`) matches the `connection-name` passed above. Authentication flows (e.g. `externalbrowser`) are handled by `snowflake-labs-mcp`.

The adapter launches the MCP server as a child process using STDIO and calls its `snowflake_sql` tool for every guarded query. If your MCP server exposes a different tool name or requires extra arguments (role, warehouse overrides, etc.), update `options.toolName` and the argument list accordingly.

## Testing

Run the Vitest suite:
```bash
pnpm test
```

The suite covers SQL guard rails and the artifact rendering contract. Extend it as you wire in real MCP adapters.

## Project Structure

The repo follows the conventions outlined in the project brief:
```
.
├─ server/        # Express app, orchestrator, Snowflake MCP client abstraction
├─ web/           # React + Vite frontend with Tailwind styling
├─ test/          # Vitest suites
├─ dist/          # Vite build output (generated)
└─ dist-server/   # Compiled server (generated)
```

## Next Steps

- Connect a real Snowflake MCP client by implementing a module that exports `createSnowflakeExecutor`.
- Swap in production-ready authentication, observability, and request tracing.
- Add richer chart heuristics (multiple metrics, segmenting) and prompt-level guardrails.
