# Repository Guidelines

## Project Structure & Module Organization
- **server/** – Express app, orchestrator, MCP client, and route handlers. Primary logic lives in `server/lib/`.
- **web/** – Vite + React frontend. Components under `web/src/components/`, utilities in `web/src/lib/`, shared types in `web/src/types.ts`.
- **mcp/** – Local adapter configuration (e.g., `snowflake-adapter.json`). Never commit secrets.
- **test/** – Vitest suites covering SQL guards and artifact rendering.
- **dist/** and **dist-server/** – Build outputs. Regenerate via `pnpm build`; do not edit manually.

## Build, Test, and Development Commands
- `pnpm install` – Resolve workspace dependencies (run once per environment).
- `pnpm dev` – Concurrent Vite and `tsx` watcher (`localhost:5173` + Express on `8787`).
- `pnpm build` – Produces production bundles (`dist/`, `dist-server/`).
- `pnpm start` – Serves compiled Express app and static frontend.
- `pnpm test` – Runs Vitest suites headlessly.

## Coding Style & Naming Conventions
- TypeScript first: use explicit types and `strict`-safe patterns, avoid `any`.
- Two-space indentation, semicolons required, single quotes preferred in TS/JS.
- React components use PascalCase (`ChatWindow.tsx`); hooks/utilities use camelCase.
- Keep Tailwind utility classes readable; extract shared styles into `styles.css` sparingly.
- When updating server logic, favor small modules (see `server/lib/sqlGuards.ts` as reference).

## Testing Guidelines
- Use Vitest (`test/*.test.ts`). Mirror the file-under-test in naming (e.g., `server.sqlGuards.test.ts`).
- Add assertions for both happy path and guardrails (errors, empty data).
- For UI changes, extend `web.artifact.contract.test.ts` or add RTL tests near related components.
- Run `pnpm test` before submitting; include new tests for regressions or new features.

## Commit & Pull Request Guidelines
- Commit messages: short imperative summary (e.g., `Add chart color legend for states`), optional body for context.
- PRs should describe motivation, outline key changes, and list testing evidence. Link issues with `Fixes #123`.
- Include screenshots or GIFs when UI changes affect layout or visuals.
- Ensure `.env` stays local; document new config knobs in README/AGENTS.

## Security & Configuration Tips
- Load runtime secrets via `.env` (`OPENAI_API_KEY`, `MCP_CONFIG_PATH`) and document defaults in `.env.example`.
- Never file-sync generated credentials or Snowflake configs; rely on relative paths and local overrides.
- Sanitize user-facing text returned from Snowflake; the orchestrator already strips multi-line errors—keep it that way when extending responses.
