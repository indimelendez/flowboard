# FlowBoard

A team Kanban board built with React, TypeScript and Vite, backed by Supabase. Everyone using the app shares one board, and changes appear live.

> **Security:** there is no sign-in. Anyone who has the app, or its project URL and publishable key, can read, add, edit and delete cards. Add sign-in before putting real team data on it or deploying it publicly.

## Run

Copy `.env.example` to `.env.local` and fill in your Supabase project URL and publishable key (already done on the original machine). `.env.local` is ignored by Git.

```sh
npm install
npm run dev      # development server
npm test         # run the unit tests once (npm run test:watch to re-run on save)
npm run build    # type-check, then production build into dist/
npm run preview  # serve the production build
```

## Layout

| Path | Concern |
| --- | --- |
| `src/components/Board.tsx` | Page layout and modal state |
| `src/components/Column.tsx` | One column and its drop target |
| `src/components/Card.tsx` | One card, drag source, edit and delete buttons |
| `src/components/CardModal.tsx` | Create and edit form |
| `src/components/ConfirmDeleteModal.tsx` | Approval step before a delete |
| `src/components/Modal.tsx` | Shared dialog behaviour for both modals |
| `src/components/CategoryBadge.tsx` | Category label shown on a card |
| `src/hooks/useBoard.ts` | Board state: cards and categories |
| `src/components/ImportBanner.tsx` | One-time import of a locally saved board |
| `src/api/board.ts` | All Supabase reads, writes and the live subscription |
| `src/lib/` | Supabase client and database types |
| `src/storage.ts` | Reads the old `localStorage` board for the import |
| `supabase/migrations/` | Database schema, permissions and live updates |
| `src/types.ts` | Shared types, columns and priorities |

## Categories

Categories group related cards, like epics in Jira. Choose one in the card form, or pick **Create new category…** to add one. Names are matched without regard to case, so a repeated name reuses the existing category. Categories are optional.

## Backend

The Supabase project is `Flowboard` (us-west-1). It has two tables, `cards` and `categories`. Row level security is on. Visitors can read, add, edit and delete cards, but can only read and add categories. The database also validates every value.

Free Supabase projects are paused after a period of inactivity. If the board stops loading, check the project in the Supabase dashboard and restore it.

## Limitations

- No sign-in (see the security note above), and no rate limit on how much data can be added.
- If two people edit the same card, the last save wins. An edit never changes the card's column.
- Categories can't be renamed or deleted, and the board can't be filtered or grouped by category.
- The board needs a network connection. There is no offline mode.
- Drag and drop uses the native HTML5 API. It has no keyboard support, and support on touch devices varies.
- Dropping a card moves it to the bottom of the new column. Cards can't be reordered within a column.
- Deleting asks for confirmation. Once confirmed, it can't be undone.

## Tests

Vitest and React Testing Library, in `src/**/*.test.ts(x)`. Supabase is replaced by an in-memory fake (`src/test/fakeSupabase.ts`, wired in `src/test/setup.ts`), and `fetch` is blocked, so tests never reach a real database or need `.env.local`. Tests run in the `America/Los_Angeles` time zone on purpose (see `src/test/globalSetup.ts`). Tests marked `Regression:` lock in earlier bug fixes.

GitHub Actions (`.github/workflows/ci.yml`) runs `npm test` and `npm run build` on every push to `main` and every pull request.

## Deploying

Vercel deploys every push to GitHub (production for `main`, a preview URL for other branches and pull requests). `vercel.json` makes the build run `npm test` first, so a failing test stops the deploy and the previous version stays live. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under Vercel > Project Settings > Environment Variables; the build can't supply them, and the app shows an error without them.
