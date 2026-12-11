# React + Astryx trial (branch `try-react-astryx`)

A test of moving HelloKhedma's frontend to React 19 with the Astryx design system (Chocolate theme), one page at a time.
Not part of the live site and not merged into main.

- **Page rebuilt:** CV check (`#/cv`), in `src/CvCheck.jsx`, with Astryx components only.
- **Scoring:** the site's own `js/atsscore.js` and `js/ats.js`, imported unchanged. Only `js/state.js` is replaced by
  `src/shims/state.js` in this build (vite.config.js), because it loads the whole app at import time.
- **Data:** career paths and CV keywords read from `supabase/seed.sql` at build time (`scripts/paths-from-seed.mjs`).
  No Supabase call, no account; the CV stays in the page.
- **Build:** `npm install && npm run build` here, or the root `npm run build` (it runs this one last). Output goes
  to `js/next-build/` (gitignored), so the site serves it at `/js/next-build/`.
- **Astryx agent guidance:** `npx astryx init --to skills` wrote `.claude/skills/astryx-project/` in this folder only,
  so it guides work on the React pages and leaves the rules of the current site (root CLAUDE.md) alone.
