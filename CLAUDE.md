# MutationPath

Vite + React 19 + TypeScript. Plain CSS (tokens in `src/styles.css`), no UI framework. Icons: `@phosphor-icons/react` (`*Icon` names). Fonts: self-hosted Geist via `@fontsource-variable`.

## Commands

- `npm test`: vitest, model tests (~2 s)
- `npm run build`: `tsc -b` then vite build; must pass before committing
- `npm run dev`: port 5173 (`.claude/launch.json` config `mutationpath`)

## Rules

- `src/model/` must not import from `src/ui/`. Model behaviour changes need a test in `src/model/*.test.ts`.
- Any claim on the page (rates, citations, "resembles X") must trace to a verified source; references are listed in `src/App.tsx` and `README.md`. Keep them in sync.
- Preset changes: re-check persistence over several seeds (the figures use drift seed 1, lasting seed 2) before shipping.
- Copy: no em/en dashes.

## Verifying in a browser

The Claude desktop Browser pane does not fire `requestAnimationFrame` or `IntersectionObserver` while the app window is out of view, so the simulations look frozen there. Verify with headless Playwright instead. In dev, `window.__mp` exposes the article's stores.
