# Pidoku frontend

The game at [pidoku.com](https://pidoku.com): React 19 and TypeScript, built with Vite, styled with
Tailwind CSS 4 and daisyUI 5. The [root README](../README.md) covers the project as a whole.

```bash
npm install
npm run dev      # http://localhost:5173, sends /api to a local API on :8080
npm run lint     # oxlint
npm test         # Vitest
npm run build    # type-check, build, and prerender the public pages
npm run e2e      # Playwright, against the real API (needs Docker)
```

Without an API running, the game plays the puzzles bundled in `src/puzzles/`.

## How it's put together

- **The game is a pure core with React around it.** `src/game/` holds the rules, moves, notes, hints
  and penalties as plain functions with their own tests. A game is one `useReducer`; there's no
  state library.
- **It keeps working offline.** Progress is saved in the browser and synced to the server, and a
  solve that can't be sent is queued and sent later.
- **Public pages are prerendered** to their own HTML at build time, so search engines see real
  content. Everything else is a single-page app.
- **Nothing drifts from the Java code unnoticed.** Where the frontend repeats a rule or a limit of the
  engine or the API, a test reads the Java source and compares them.

## Tests

| | What it covers |
|---|---|
| Vitest | Game logic, saved data and API calls, mostly as plain functions. Tests that need a page start with `// @vitest-environment jsdom` and use React Testing Library |
| Playwright | The real app against the real API, at desktop and phone sizes: see [e2e/README.md](e2e/README.md) |
