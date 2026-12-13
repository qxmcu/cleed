# Cleed progress

Updated by the AI coding agent at the end of every task.

## Done
- Repo created; docs uploaded.
- Kickoff (12 Dec 2026):
  - Stitch screenshots (143 screens) in `design/stitch/screenshots/`, re-encoded as WebP q80, full page: 4.9 MB instead of 56 MB of PNG. The branch was rewritten so the PNGs never land in history.
  - Plan changes applied to `docs/blueprint.md`, `docs/build-spec.md`, `design/stitch/NOTES.md`, `CLAUDE.md` and the Phase 2 prompt:
    - no Microsoft sign-in;
    - dev email outbox;
    - Worker `cleed` at `https://cleed.qxmcu.workers.dev`;
    - the 18 gap answers.
- Phase 1, foundation (branch `claude/peaceful-mccarthy-f55fx1`):
  1. **Scaffold.**
     - SvelteKit 3 + Svelte 5 + Hono on Workers, with adapter-cloudflare 9.1.0 and wrangler.jsonc.
     - TypeScript strict, ESLint, Stylelint (token-only colours, no shadows or gradients), Prettier.
     - Vitest and Playwright.
  2. **Migration `0001_init.sql`.** The full data model, FTS5 tables (posts, builds, users, news), append-only consents and moderation log, and every hot query checked against an index. `scripts/seed.ts` writes deterministic demo data.
  3. **Security.**
     - Nonce CSP with no `unsafe-inline`; strict headers on HTML and API responses.
     - CSRF via a double-submit `__Host-` cookie plus an Origin check.
     - Rate-limit bindings and one error shape.
     - `sendEmail()` writes to the dev outbox with the recipient encrypted (AES-GCM, `DATA_KEY`).
     - `rows_read` is logged in dev, with a warning above 1,000.
  4. **Design tokens.**
     - Dark, Paper and System themes, set by cookie with no flash and no inline script.
     - Self-hosted subset fonts, the grain overlay, the logo and the app icons.
  5. **Base components.**
     - 40 components with every state in the spec's component table, under `src/lib/components/`.
     - A dev-only gallery at `/dev/components`.
  6. **App shell.**
     - Top bar, left nav (desktop labels; collapsible icons on tablet), phone bottom bar that tucks away on scroll, right rail, footer, banner slot and skip link.
     - Dev-only `/dev/shell` shows the signed-in variant.
  7. **System pages.**
     - 401, 403, 404, 429 (countdown and auto-retry), 500 (with an error ID), daily limit and maintenance, all through `+error.svelte`.
     - A suspended/banned page component, the offline bar (with `needsNetwork` buttons) and the old-browser banner.
     - The 16 illustrations as named placeholders (`Illustration.svelte`).
  8. **CI and deploy.** `.github/workflows/ci.yml` runs check, lint, unit tests and Playwright at 360/768/1440. On `main` it:
     - applies D1 migrations remotely;
     - deploys the Worker;
     - creates `DATA_KEY` once if it's missing;
     - smoke-tests the live URL.
- Checks at the end of Phase 1:
  - `pnpm check`: 0 errors.
  - `pnpm lint`: clean.
  - Unit and API tests: 81 passed.
  - Playwright: 93 passed and 3 skipped (width-specific tests).
  - Lighthouse accessibility: 100 on `/dev/components` and `/dev/shell` in Dark and Paper.
- Phase 2, core loop, sign-ins and notifications (branch `claude/vibrant-goodall-bg6kpa`):
  1. **Sign-in.** OAuth for GitHub, Google, Discord and GitLab with state + PKCE (GitHub asks for `user:email`); accounts keyed to (provider, provider ID), never merged by email; pending-identity cookie until onboarding step 1; sessions, new-device emails, sign out and sign out everywhere; linking and unlinking (the last method can't be removed). `/signin` with every error state and Turnstile.
  2. **Tiers.** Member and Builder, with the GitHub/GitLab repo check at sign-up; a Member's one build waits in the queue.
  3. **Onboarding 1–5 (adults).** Age band from birth month and year (under 14 refused; 14–17 refused until the teen path ships), handle checks, Terms, consent notice, interests, swear masking, theme, optional consents, repo import, follow suggestions, first post or launch.
  4. **Editor** at `/new` and `/edit/:id`: four types, build form, Write/Preview through `POST /api/markdown/preview`, autosave every 3 s with restore, flair, community, tags, Mature, Ctrl/Cmd+Enter. Server checks: content notice, link block for the first 24 h, self-promo cooldown (time left shown), repeat check, flair. Upload pipeline (`/api/upload`, magic bytes, 200 KB, browser compression, alt text, AI label) behind `UPLOADS_ENABLED`.
  5. **Feeds.** Following, Latest, Top (hourly hot scores from GitHub Actions) and Discussions; keyset pagination of 25; Cache API for shared pages; the new-posts pill; flair chips and Hide Mature. Measured `rows_read` per page: Latest 58, two flairs 45, Following (12 people) 81.
  6. **Post and discussion pages** (`/p/…`, `/b/…`): comments 3 levels deep with Continue thread, sort, edit, delete, report, hide a user's comments; votes with the approved karma rules; bookmarks, share, swear masking, Mature, deleted/removed/held/locked states; lock and top answer for discussions. Lazy, self-hosted highlight.js.
  7. **Notifications.** Bell dropdown, `/notifications` with tabs and grouping, Web Push (RFC 8291 + VAPID in WebCrypto, `/sw.js` with no caching, explainer sheet), Telegram bot linking, Discord webhooks, quiet hours 22:00–08:00 IST, 10-minute push bundling, outbox flushed by GitHub Actions; security emails to the dev outbox. Settings: sign-in methods, notifications, connections.
  8. **Landing page** with the Ship Friday empty state, how it works, a portfolio preview labelled "Example" (a fixed copy of the seeded member `asha_builds`, `src/lib/shared/example-profile.ts`), glass-box points, promises and the latest 5 posts.
- Checks at the end of Phase 2:
  - `pnpm check`: 0 errors. `pnpm lint`: clean.
  - Unit and API tests: 206 passed (permissions, karma, votes, consent, onboarding, posting, uploads, notifications, Web Push crypto, feeds and their `rows_read`).
  - Playwright: 114 passed and 3 skipped (width-specific). Key user flows 1, 3, 5 and 10 pass at 360, 768 and 1440 px against the stub server (`tests/stub/server.ts`); `scripts/test-dev-vars.ts` writes test-only `.dev.vars`.
- Fixes after the Phase 2 deploy (13 Dec 2026):
  - **Sign-in works with ad blockers.** Ad blockers block `challenges.cloudflare.com`, so every sign-in failed the Turnstile check. Turnstile is gone from sign-in; the OAuth provider is the bot check and the RL_AUTH limit stays.
  - **Fail-open human check on the first post** (editor and onboarding step 5). The widget loads in the background and gets 5 s. With no valid token the post is still accepted, held for review (`posts.held_reason = 'human_check'`), and the account is marked `users.human_check = 'unverified'`: for 7 days its posts, comments and reports also go through `RL_WRITE_NEW` (5 a minute) and links stay blocked. A calm note appears when the widget is blocked. Migration `0003_human_check.sql`; tests in `tests/api/human-check.test.ts`, `tests/api/auth.test.ts` and `tests/e2e/flows/human-check.test.ts` (a stand-in widget at `/dev/turnstile-stub`, development only).
  - **No blue tap box on mobile.** `-webkit-tap-highlight-color: transparent` globally; controls with a hover fill now show the tonal `--pressed` fill on `:active`, the bottom bar included.
  - `docs/build-spec.md` and `docs/blueprint.md` updated to match.

## Decisions (Phase 1 review, 12 Dec 2026)
- Report reasons approved; added to the spec's Report dialog row.
- Badge tooltip and Mark "how to earn" wording in `src/lib/shared/catalog.ts` approved.
- System page illustrations approved: 401 uses "welcome", 403 "glass-box", maintenance "server-error".
- YouTube: link card only, never embedded; the CSP stays without `frame-src`.
- Analytics: server-side D1 counters only, no client script.
- Scheduled jobs (daily counter reset, ban-list sync, notification outbox) run in GitHub Actions and call HMAC-signed Worker endpoints.
- R2 is not enabled yet. The upload pipeline is built behind `UPLOADS_ENABLED=false`; upload controls stay hidden until the flag is on.

## Decisions (Phase 2 plan, 12 Dec 2026)
- Karma (as built in `src/lib/server/content/votes.ts`): +1 per upvote received, −1 per downvote received; self-votes and votes from accounts under 24 h earn nothing; upvotes add at most 50 karma a day (IST); never below 0; vote weight `1 + log10(karma + 1)`; downvoting needs 50 karma.
- `marked` (56.9 KB) approved; it runs on the server only. highlight.js is self-hosted, lazy and limited to common languages.
- Llama Guard writes `ai_labels` only and never acts.
- Phase 2 ships three settings pages: sign-in methods, notifications, connections.
- Tests use the stub server; no localhost OAuth apps.

## In progress
- Phase 3.

## Deferred from Phase 2 (spec items not built yet)
- Ship Friday tab and results (no entries exist yet; the landing page shows the spec's empty state).
- Feedback button, feedback summary and the build page's version history (the feedback phase).
- AI tone nudge on comments and the AI Mature suggestion in the editor (need a synchronous model call).
- Link unfurl preview inside the editor (the post page shows it after posting), project hub picker, collaborators.
- Teen sign-up path (parent consent) and `/verify-builder`.
- Following merges at most 100 follows per page; above about 35 follows a page costs more than 100 rows. A fan-out timeline table would fix it.

## Open questions
- **Counts format**: Indian grouping (1,00,000) everywhere, as the microcopy rules allow.
- **FTS**: 4 external-content FTS5 tables (posts, builds, users, news) instead of one, so each search tab uses its own index. A `post_revisions` table holds build version history.
- **To test on the first deploy**: the Cache API on workers.dev, and a Zero Trust Access app on the `/admin` path only.
- **Avatar menu button**: accessible name "Account menu" while the visible text is the initials; Lighthouse flags this in a non-scoring audit.
- **Craft rank thresholds** are due in Phase 3.
- Copy written without a spec source, pending review: the Terms 5-line summary and consent notice text (onboarding step 1, needs legal review), bell texts, the push explainer and iPhone steps, sign-in and link error messages, editor and empty-state lines ("Nothing here yet.", "Couldn’t load the feed"), landing section headings ("Your portfolio", "Our promises"), delete-dialog lines and the Telegram/Discord confirmations.
- `/legal/terms` and `/legal/privacy` are linked from onboarding but the legal pages don't exist yet.
- `JOBS_HMAC_KEY` must hold the same value in the Worker secrets and the GitHub Actions secrets; the session could not set the GitHub secret.
- Still open from kickoff: official launch communities (5–6); domain/TLD (blocks Resend and the cookie-less media subdomain); the teen consent verification method (Rule 10).
