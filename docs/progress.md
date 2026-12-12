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

## In progress
- Phase 1 PR review and the first deploy (runs when the PR merges to `main`).

## Open questions
- **R2 isn't enabled** on the Cloudflare account; creating the bucket failed with code 10042. Enable R2 in the dashboard, then the `MEDIA` binding gets added. Uploads (Phase 3) need it.
- **Report reasons**: the spec has the report dialog's flow (reason, then note, then sent) but no list of reasons. Proposed: Spam or scam · Attacks a person · Harassment or threats · Sexual content · Self-harm · Personal info (doxxing) · Malware or phishing · Impersonation · Fake role or impersonation (career entries) · Breaks community rule (pick rule) · Something else. Needs your OK.
- **Badge tooltips and Mark "how to earn" lines**: I wrote these from the spec and Blueprint definitions (`src/lib/shared/catalog.ts`). Please review the wording.
- **System page illustrations**: the spec names one for 404, 500, rate limit/daily limit and banned. For the rest I picked: 401 uses "welcome" (the door), 403 uses "glass-box", maintenance uses "server-error". OK?
- **YouTube click-to-load embeds**: they need `frame-src https://www.youtube-nocookie.com` in the CSP, and CLAUDE.md allows only Turnstile as a third party. Proposal: open YouTube in a new tab (a link card) and never embed. Decide before Phase 2's Markdown renderer.
- **Cron triggers**: the adapter-generated Worker has no `scheduled` handler. The 3 crons in the spec need either a small second Worker or GitHub Actions schedules. Proposal: GitHub Actions, which already handles ingest and digests.
- **Counts format**: I picked Indian grouping (1,00,000) everywhere, as the microcopy rules allow.
- **FTS**: the spec says "an FTS5 table"; I built 4 external-content tables (posts, builds, users, news) so each search tab uses its own index. I also added a `post_revisions` table for build version history.
- **To test on the first deploy**: the Cache API on workers.dev, and a Zero Trust Access app on the `/admin` path only.
- **Avatar menu button**: its accessible name is "Account menu" while the visible text is the initials. Lighthouse flags this in a non-scoring audit. I kept it because "Account menu" says what the button does.
- **Karma values** are due in Phase 2 and **Craft rank thresholds** in Phase 3, for your approval.
- Still open from kickoff: official launch communities (5–6); domain/TLD (blocks Resend and the cookie-less media subdomain); the teen consent verification method (Rule 10).
