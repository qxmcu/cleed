# Cleed progress

Updated by the AI coding agent at the end of every task.

## Done
- **Discover builds as the product leaderboard (16 Dec 2026):** the existing Discover builds page is the leaderboard (ranked by upvotes, This week and All time among its boards); no second leaderboard was added.
  - After publishing a build, its page asks "Post this on the leaderboard?" once; the owner bar gains "Discover listing".
  - No human approval: before a listing is saved, an AI check (Workers AI, schema-checked, own 1,000-Neuron daily budget) returns fields to fix (422 `listing_needs_fixes`, `error.issues`) and an estimate 1–10 shown as "AI estimate N/10". If the AI is unavailable or invalid, the plain checks decide and no estimate is stored.
  - Top-4 badges: the hourly `discover-top` cron job records holders of places 1–4 on This week and All time (listings with 3+ upvotes); 24 hours held earns a README badge (`/badge/top/<postId>/<board>.svg`), shown with Markdown and HTML snippets on the listing page, plus a `discover_top` notification.
  - Migration 0025. Discover rows restyled as hairline rows (the rank no longer uses the code font). Privacy Notice 1.8.
  - Tests: `tests/unit/discover-leaderboard.test.ts`, `tests/api/discover-leaderboard.test.ts`, `tests/e2e/leaderboard.test.ts`, `tests/unit/cron-schedule.test.ts`.
- **Custom feedback forms (16 Dec 2026):** a build's author makes shareable forms with their own questions (short and long answers, one or several choices, 1–5 ratings, required or optional; templates First impressions, What to fix, Blank) at `/forms`, linked from the build's owner bar and the account menu. Anyone with the link answers at `/f/:slug`: signed-out visitors pass Turnstile and the per-IP write limit, members answer once. The author sees answers without names, per-question tallies, and an AI report in a fixed template (summary, liked, problems, fixes, next steps, counts) from 3 answers, schema-checked, with its own daily Neuron budget. The report can be shared as a view-only link `/r/:token` (summary and counts, never answers; the author can turn it off) and saved as PDF through the browser's print style. A README badge (`/badge/feedback.svg`, served before any cookie is set) comes with Markdown and HTML snippets.
  - Migration 0024 (`feedback_forms`, `feedback_responses`, `feedback_reports`). API errors can name the question at fault (`error.field`). The data export gains `form_answers` and `forms`.
  - Privacy Notice 1.7 (a Feedback forms section, a row in the data table, Turnstile on signed-out answers) and Data Retention 1.3. `required` versions are unchanged.
  - The dev Turnstile stand-in now issues a fresh token after a reset, like the real widget.
  - Tests: `tests/unit/forms.test.ts`, `tests/unit/badges.test.ts`, `tests/api/forms.test.ts`, `tests/e2e/forms.test.ts`.
- **Community creation open to members (16 Dec 2026):** any member who can post may create a community; the `COMMUNITY_CREATE_OPEN` flag and the Builder, 100-karma and 30-day rules are removed (john). Limits: one new community a day (archived ones count), up to 3 live communities owned, the usual write rate limit, and teens can't create communities that allow Mature posts. The Moderator Agreement is still required and recorded, and posts in new communities go through the same moderation. Tests: `tests/api/communities.test.ts`, `tests/e2e/communities.test.ts`.
- **Site-wide redesign (16 Dec 2026):** a quiet, plain web-tool look replaces the paper-cut style everywhere (design rules in `CLAUDE.md` › Design and `docs/build-spec.md` › Design tokens and components).
  - One dark theme (`src/lib/styles/tokens.css`); the theme switcher, the Paper theme, the `cleed_theme` cookie, the "/" search shortcut and the keyboard shortcuts dialog are removed. Geist Sans (self-hosted) for headings, Inter for the rest, the system monospace only for code. Hairline borders, 2–3 px radii; the primary button is a light fill with dark text, secondary buttons are bordered; terracotta is kept for small signals. Stylelint rejects raw hex outside `tokens.css`, shadows, gradients, and text in the canvas or well colour.
  - Shell: collapsible desktop left nav and a foldable "Your communities" list (essential cookies `cleed_nav`, `cleed_nav_communities`); a narrower search field; a two-column footer with the legal links. Onboarding runs in a focused frame: wordmark only, no navigation, search, banners or footer on any width.
  - Landing (`src/routes/Landing.svelte`): an introduction ("Cleed is a place to share what you're building and get feedback on it."), one Join Cleed button, then Features, Reviews and Moderation rows, and Built on Cleed when 3 real posts qualify. HeroCollage, FeatureScene, the illustrations and the scroll-reveal script are deleted.
  - Restyled: sign-in, onboarding steps 1–5, parental consent, re-auth, settings, home feed, build and post pages, comments and feedback, communities and the community page, messages (full-height two-pane frame from 1024 px), news, search, profiles, modlog, system and error pages.
  - Ship Friday is hidden from navigation, the rail and the landing (`SHOW_SHIP_FRIDAY = false` in `src/lib/shared/features.ts`); its page and jobs still work.
  - The support/donation page (`/support`) is removed, along with its components and sitemap entry. Site copy no longer links the repository or calls Cleed open source (about, status, changelog, legal "What changed").
  - Legal: the DRAFT banner and the `draft` flag are gone ("First draft." became "First version."). Terms 1.5 (wording); Privacy Notice 1.6 (DPDP Rules 2025 named, security-log basis, a breach-notification section); Cookie Notice 1.1 (theme cookie removed; device, appeal and the two navigation cookies listed); Accessibility 1.1. Onboarding step 1 now shows the Terms version actually recorded (it showed v1.0 while 1.4 was recorded). `required` versions are unchanged, so no re-consent prompt.
  - Tests: e2e landing, legal, shell, launch and components tests rewritten for one theme and the new landing; `expectNoWayOut` checks the focused onboarding frame in flow 01.

- **Landing page redesign and /features (15 Dec 2026):** the signed-out landing (`src/routes/Landing.svelte`) is now eight short sections, in order: hero ("Show what you've built.", Join free, See what's being built), portfolio, structured feedback, Ship Friday, fair by design (link to /modlog), a one-line promise strip, Built on Cleed and a final call to action with a link to /features. About 3.5 screens tall at 1440 px.
  - Real data only (`src/lib/server/content/landing.ts`). Ship Friday shows a leaderboard only when this IST week has 3 or more real entries; otherwise one line ("Every Friday, share what you shipped.") and its illustration. Built on Cleed shows 3 builds or devlogs that are featured by an admin, or that have at least one review (builds), one comment (devlogs) or 3 upvotes; it is hidden when fewer than 3 qualify. Untitled, Mature, private-community, held and under-18 posts never appear there. The latest-posts feed and the example profile (`example-profile.ts`) are removed.
  - Admins feature a build or devlog from the post's More actions menu ("Feature on the landing page"); `PUT /api/admin/posts/:id/featured`, migration 0023 `posts.featured_at`.
  - `/features` lists every feature once, one line each, under Build and share, People and careers, Talk, Stay in the loop, and Safety and control (`src/lib/components/landing/content.ts`). Linked from the footer and the landing; in the sitemap.
  - Motion is the same style as before: rising hero words, the drifting hero collage, scroll reveals, parallax background shapes and cut-paper scenes that assemble on reveal (all still with reduced motion). The feature marquee and the sticky feature story are removed with their content.
  - Tests: `tests/api/landing.test.ts`, `tests/unit/features.test.ts`, `tests/e2e/landing.test.ts`.
- **Images served from cleed.fyi/media (15 Dec 2026):** the `media.cleed.fyi` custom domain could not be added, so the main Worker serves uploads at `https://cleed.fyi/media/<key>` (`MEDIA_ORIGIN`). The hook hands `/media/...` to `media/serve.ts` before anything can set a cookie, so media responses never carry `Set-Cookie`, and the Cache API key is a synthetic URL that ignores the cookies browsers send. Every response has the stored image type (only WebP, PNG, JPEG or GIF are served), `nosniff`, `Content-Disposition: inline` and `Content-Security-Policy: default-src 'none'; sandbox`. The CSP `img-src` needs only `'self'` now; `robots.txt` disallows `/media/dm/`. The CI smoke test checks those headers on the live site.
  - The per-member total grows with Craft rank: 300 (Apprentice), 600 (Maker), 1,000 (Craftsperson), 1,500 (Master). The daily 30 and the 8 GB pause are unchanged.
  - Chat photos: `GET /api/dm/:id/media?sha=…` returns fresh signed links for photos in that conversation (members only, up to 25 at a time). `DmPhoto.svelte` asks for one two minutes before a link expires and again if loading fails, shows a quiet frame meanwhile, and falls back to the photo's description, so an old chat never shows a broken image.
  - Privacy Notice 1.5: Backblaze named as the image store; "Deleted images are permanently removed from storage within 7 days." Cleed's B2 delete hides the file; the bucket's lifecycle rule (set by the owner) removes hidden versions.
- **Admin protection without Zero Trust (15 Dec 2026):** Cloudflare Zero Trust needs a card, so it is dropped from `CLAUDE.md`, the blueprint and the spec (with R2 as the current image storage).
  - The server-side admin role check is unchanged. On top of it, `/admin` pages and `/api/admin/*` need an OAuth sign-in within the last 24 hours: the later of the session's sign-in time and its last provider re-confirm (`src/lib/server/auth/admin-fresh.ts`). Older admin sessions are redirected to `/reauth/admin?next=…` (pick a linked provider, come straight back); the API answers 401 `reauth_required`.
  - Every admin session start (an admin account signing in, or re-confirming for admin tools) sends the founder a push and Telegram alert: who, device (for example "Chrome on Android") and time in IST with UTC in brackets, never the IP address. New event `admin_signin`: always on, ignores quiet hours, never sent to Discord.
  - Tests: `tests/api/admin-protection.test.ts`, `tests/e2e/admin-reauth.test.ts`.
- **Images on Backblaze B2 (15 Dec 2026):** R2 needs a card on the account, so uploads go to a private Backblaze B2 bucket through its S3-compatible API.
  - `src/lib/server/media/store.ts`: one storage interface (`put`, `get`, `delete`) with a B2 backend (SigV4 signing in `sigv4.ts`, WebCrypto only, checked against the AWS worked example) and an R2 backend for a later move. B2 is used when the `B2_KEY_ID`, `B2_APP_KEY`, `B2_BUCKET`, `B2_ENDPOINT` and `B2_REGION` secrets are set.
  - `/api/upload` keeps every rule (auth, ≤ 200 KB, magic bytes, WebP/PNG/JPEG, GIF with `?kind=gif`). Dedupe stays on `media_uploads (sha256, user_id)` (migration 0014): the same bytes are stored once and linked to each uploader.
  - Free-tier guards (`media/usage.ts`, all D1 counters): 30 new images a day and 300 in total per member (admins exempt), uploads pause with a friendly message above 8 GB stored, and a Backblaze cap refusal pauses uploads until 00:00 UTC (5 other refusals in a day do the same). Admin › Dashboard has an "Image storage" section: uploads state, bucket size, and today's Backblaze calls and downloads.
  - Serving (`media/serve.ts`): the Worker answers `MEDIA_ORIGIN/<key>` (now `https://cleed.fyi/media/<key>`, see above). Cache API first; on a miss a signed GET from B2, then cached (7 days at the edge). Public images: `Cache-Control: public, max-age=31536000, immutable`. Chat images: `/dm/<key>?e=&s=` links signed for 1–2 hours after the conversation check, `private, max-age=3600`. Always nosniff, the stored type, no cookies. A failure serves a calm "image unavailable" placeholder (not cached).
  - Deleting (`media/release.ts`, migration 0022 `media_trash`): deleting a post or comment, removing images in an edit, replacing an avatar, deleting an account and chat photo expiry queue files nothing else uses; the 15-minute `dm-compact` job deletes up to 20 a run from B2 and purges the cache entry.
  - Avatar upload on Settings › Profile (centre crop to a 400 px square in the browser; the server only accepts square images). Avatars show in the top bar, profile header, feed cards and the post page. Post images now show on the post page.
  - `UPLOADS_ENABLED` is `"true"` in `wrangler.jsonc`. `/api/health` reports `media` (`b2`, `r2` or `off`) and `uploads`.
- **Landing page redesign (13 Dec 2026):** signed-out pages no longer collapse into the 240 px nav column at 1200 px and up (a CSS order bug in `AppShell.svelte`). The landing page is now an animated scroll story of every feature plus a full safety section (`src/lib/components/landing/`), with `tests/e2e/landing.test.ts`.
- **About Cleed**: the public `/about` page describes the portfolio, feedback and open moderation, and is available from the shell footer and right rail.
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

## Done after the community flairs PR (14 Dec 2026, pushed to main)
- **User flairs on comments:** in a community post's thread, each commenter's user flair shows next to their name (one primary-key lookup per page of comments).
- **Support Cleed** (`/support`, "Support Cleed" in the account menu, "Support" in the footer):
  - UPI payment, directly to the maintainer: a QR drawn from the UPI ID (`shared/support.ts`, always dark on light so scanners read it), the UPI ID with Copy, and on phones a "Pay with a UPI app" button (`upi://pay`). Cleed doesn't process or store payments.
  - Free ways to help: star the repo, share Cleed, stay active.
- **Phones:** the signed-in home shows Ship Friday and Discover builds links under the composer (the left nav is hidden below 768 px).

## Done in the community flairs and rules PR (14 Dec 2026)
Reddit-style flairs and rule acceptance for communities, requested by john on 14 Dec 2026. Community flairs sit next to the site-wide post flairs and post types (john's pick); nothing about the existing flairs changed. Migration `0020_community_flairs.sql`. Tests: `tests/api/community-flairs.test.ts`, plus updates in `tests/api/communities.test.ts`, `addons.test.ts`, `blocks-rss-sorts.test.ts` and `tests/e2e/communities.test.ts`.
- **Post flairs per community.** Each community has its own list (table `community_flairs`, kind `post`). Every community, old and new, starts with Discussion, Question, Showcase and Resource. Mods rename, recolour, add (up to 20) and delete them on the mod page's new Flairs tab. A community always keeps at least 2, and the server checks that again inside the delete statement. Every new post in a community must pick one (`community_flair_required`), and only that community's flairs are accepted. An edit can switch to another flair or keep the old one. The chip shows on feed cards and on the post page.
- **User flairs.** Mods add them (kind `user`), and members pick one when they join or later from the Joined menu ("Your flair"). Mods can make a user flair mandatory, but only when at least one exists. While it's mandatory, the last user flair can't be deleted and members can't clear theirs. The author's user flair shows next to their name on community posts.
- **Rules on joining.** When a community has rules, joining (`POST /communities/:slug/join` or an invite link) opens a dialog. It lists the rules, has an unticked "I accept the rules" box, and shows the user flair picker. The server answers 428 `rules_required` or `user_flair_required` until those are met, and records `rules_accepted_at` on the membership. Members who joined earlier, through onboarding or before a flair became mandatory, see "Finish joining" on the community page. They can't post there (403 `community_terms`) until they finish. Comments aren't gated. Admins post anywhere.
- Flair changes are logged in the community modlog (`community_save_flair`, `community_delete_flair`, `community_user_flair_required`).
- Not built (left for later): filtering a community feed by flair.

## Done in the bug-hunt fixes, batch 5 (14 Dec 2026)
Batch 5 covers section 7 of `docs/reviews/bug-hunt-2026-12-14.md` (messages, group chats, notifications, push, email, cron, uploads) that batches 1 and 2 hadn't already fixed. Tests: `tests/api/bug-hunt-5.test.ts`, plus updates in `tests/unit/email.test.ts` and `tests/unit/cron-schedule.test.ts`. Migration `0019_bug_hunt_5.sql`.
- **Requests:** the 5-a-day limit counts message requests only (`dm_conversations.requested_at`), not groups or mutual-follow chats. A reopened chat starts a new request, and the receiver sees that request, not the chat's first two old messages (`request_seq`). Blocking someone from a request clears its unread count and takes it out of Requests.
- **Sending:** the browser sends one message at a time per chat, in order, with a client id; a retry after a lost response returns the stored message instead of sending it twice (`dm_messages.client_id`).
- **Photos:** a photo deleted for everyone is removed from storage once no other message uses it, and chat photos are cached at the edge for an hour instead of a year. GIPHY GIFs in chats never turn into "Photo expired" and no longer stop message packing.
- **Group notifications:** group messages and invites now notify (push and Telegram, never Discord). A member is queued when a message reaches them after they had read everything, or 30 minutes after the last one that did, never while muted. Two are told right away; the new `group-notify` job (every 10 minutes) sends the rest. Reading a chat drops its pushes that haven't gone out yet, and a bundle of messages from several chats opens Messages.
- **Group membership:** someone the owner or mods removed can't rejoin a community group by themselves (an invite lifts it). Leaving, blocking or being banned from a community takes the member out of its groups. An owner who is banned hands their groups to the longest-serving mod (else member); a deleted account does the same and leaves its groups. A member who turned 18 can't send in teen groups (a few are moved out at once by the daily job). Creating a group with only invalid handles creates nothing. Clearing a group invitation declines it, and members in cool-off can still decline or leave. Removed and departing members are dropped from the live connection at once.
- **Chats:** a teen chat after an unfollow shows as closed instead of failing every send. The chat badge leaves out muted chats; the inbox preview leaves out a message deleted for oneself. After a kick or an expired ticket, an open chat reconnects instead of polling for the rest of the session. The admin report summary for a group lists the people in the reported messages and the reporters.
- **Retention:** archived message blocks are deleted on the same rule as messages (every remaining member cleared past them 30+ days ago).
- **Push:** the service worker subscribes again on `pushsubscriptionchange`, and the next page load sends the new endpoint to Cleed.
- **Email:** when Resend refuses or doesn't answer, the email is queued and retried by the `group-notify` job (3 tries within a day, same idempotency key), then marked failed. The body is erased once sent or given up on.
- **Findings checked and not changed:**
  - H1 to H7, M1 and L7's address check were fixed in batch 1; L10's move to 18+ in batch 2; L5 (the Best of Cleed toggle) is hidden by decision.
  - M11 (quiet hours fixed to IST): kept on purpose. Cleed uses one zone for shared schedules, labelled "IST (UTC+5:30)" (decided 14 Dec 2026).
  - L12: requests still count in the chat badge, so new message requests are noticed. A preview of a chat whose last message was packed into the archive stays blank.

## Done in the bug-hunt fixes, batch 4 (14 Dec 2026)
Batch 4 covers section 6 of `docs/reviews/bug-hunt-2026-12-14.md` (moderation, appeals, admin, community mods, AI review) that batch 1 hadn't already fixed, plus founder protection (requested in chat on 14 Dec). Tests: `tests/api/bug-hunt-4.test.ts`. Migration `0018_bug_hunt_4.sql`.
- **Founder protection:** one account is the founder (`users.is_founder`; the migration marks the earliest admin). Only the founder grants or revokes admin. Nobody can ban, mute, suspend, strike, warn or demote the founder, or remove, hold or relabel the founder's content, and co-admins can't take account actions against other admins. The server checks this in `moderation/founder.ts`, and database triggers refuse a demotion, ban, cool-off, strike or founder-flag change on the founder even if a code path skips the check.
- **Reports that could never close:** reports on a community, a feedback reply or a career entry, and on content that was deleted, now open in the queue as "Reports on …" with a link and one action, Dismiss. Deleting a post or comment, or wiping an account, dismisses its open reports, clears its AI review flags and drops pending AI retries (`moderation/close.ts`).
- **Decisions and notices:** Approve only tells the author "Your post is live" when it was held or removed, and comments say "comment". The moderator's message is added to hold, lock, Mature, flair and approve notices. An automatic Track A lift now tells the member, like a manual one.
- **AI review:** community rules go to the model as data in the user turn, never in the system prompt. A wrong flair is only ever a suggestion to the author (confident, posts only, different from the current flair), never a reason for human review. Budget, outage and link-check failures wait in the backlog with no label and nothing shown to the author. `/moderation/suggest` has its own small daily budget. The author is told when the AI holds or hides their content, with the reason and an appeal link. The most severe AI results (removed, child safety, malware, doxxing, violent crimes) go to the top of the queue. An edit that passes the check lifts a hold the AI placed (never one by a moderator).
- **Community mods:** settings keep the banner (colour and motif pickers) and pre-tick the allowed flairs, and only the owner sees Archive. Mods can remove and restore comments (a comment a site admin removed stays removed), restore posts they removed, and dismiss reports. Remove and lock close the item's community reports, and the author is told about removals, restores, locks and community bans. Escalate hides once a report is escalated. The mod queue lists live posts only, newest first, from a new index. A private community's modlog is only visible to people who can open the community.
- **Admin:** the admin can remove a community mod who is banned or in cool-off.
- **Mature and teens:** posts by under-18 members can't be marked Mature (the server refuses, the button is hidden and the queue never suggests it), so a teen never loses access to their own post.
- **Appeals:** a note (nudge) shows no appeal form. Signed out, the appeal page offers the appeal-only provider sign-in only for bans; other decisions use a normal sign-in that comes back to the decision, and the OAuth callback falls back to that when the account isn't banned. During an appeal-only session, other pages send the member back to their decision instead of a bare 403.
- **Public figures:** /transparency and /modlog count content and member decisions only (`PUBLIC_DECISIONS` in `shared/policy.ts`), never admin housekeeping or appeal rows, so nothing counts twice. AI-label appeals and how many were overturned have their own lines, and the modlog's "AI flags overturned" includes them.
- **Masking:** the admin's slur list is masked in titles, build names and one-liners for everyone, as in bodies, whatever the member's masking setting (`content/masking.ts`).
- **Dates:** the cool-off banner and the community Bans tab show IST (UTC+5:30).
- **Triage:** "Load more" drops items already shown or decided in this visit.
- **Findings checked and not changed:** M6, M7, L2 and L4 were already fixed in batch 1.
- **Open:** community decisions (remove, lock, community ban) notify the member but have no appeal of their own yet; the spec doesn't say whether these go to the community's mods or to Cleed.

## Done in the bug-hunt fixes, batch 3 (14 Dec 2026)
Batch 3 covers section 5 of `docs/reviews/bug-hunt-2026-12-14.md` (posts, feeds, comments, communities, builds, search, profiles) that batch 1 hadn't already fixed. Tests: `tests/api/bug-hunt-3.test.ts`. Migration `0017_bug_hunt_3.sql`.
- **One "visible to viewer" rule** (`visiblePostSql`) now also guards profile builds, featured builds and side blocks, the profile Posts tab (no community-hidden posts or plain reposts), hub timelines, build-page mentions, news discussions (no plain reposts either) and the build feedback page. Ship Friday leaves out private-community and community-hidden builds.
- **Search:** Mature builds are left out for teens and signed-out visitors (search and suggestions), community-hidden builds are left out, and titles, build names and people's names are swear-masked for those who mask.
- **Private originals:** reposts and quotes of a private-community post show the "not available" stub (or no card) to people outside the community.
- **/stack/:tag** lists builds using a tool, newest first, from a `build_stack` index kept in step with `builds.stack` by triggers. `GET /api/stack/:tag` pages it.
- **Mark as top answer:** the discussion author can mark (or clear) a top-level comment from its menu; the server refuses replies.
- **Blocking and follows:** blocking lowers both follow counts for each follow it ends, and a member who blocked someone can't be followed by them.
- **Link previews** keep apostrophes and `>` in titles and descriptions, decode numeric entities, and cut long descriptions to 200 characters instead of dropping them.
- **Votes:** plain reposts and news shares have no votes (server 400, no vote control on the card); Mature posts and blocked authors can't be voted on; a double-click no longer shows an error. Builds show upvote only in feeds.
- **Feeds:** the new-posts pill counts with the feed's flair and Mature filters and uses the newest post's server time; pinned community posts don't repeat on later pages; an edited post no longer drops out of cached pages; a page where everything was hidden for the member still offers Load more; muting from a card removes that author's cards at once; titles mask the admin's extra words too.
- **Edits:** the community picker and "Also share to main feed" are replaced by "Posted in …" when editing, and an archived community or one the author has left no longer blocks an edit (a community ban still does).
- **Counts:** a held discussion of a news item counts once it is approved, not before; hub followers are only told about devlogs in private communities they can open.
- **Findings checked and not changed:**
  - M12 (relisting brings back old Discover upvotes) is wrong: `discover_votes` has `ON DELETE CASCADE` to `discover_listings`, and D1 enforces foreign keys (`PRAGMA foreign_keys` is 1), so removing a listing deletes its votes.
  - L5, the `post_count` part: the count means "posts ever made" and decides newcomer protection for the first 3 posts. Lowering it on delete would let a member delete posts to become a "newcomer" again, so it stays.
  - L3 was already handled: Home dedupes cards by id when loading more, and a plain repost's card carries the original's id.
  - L15: the spec allows "blurred or hidden" for adults with Show Mature off, and hidden is the current behaviour.

## Done in the blocks, RSS and sorts PR (14 Dec 2026)
Requested in chat on 14 Dec. Tests: `tests/api/blocks-rss-sorts.test.ts`. Migration `0016_blocks_rss_sorts.sql`.
- **Block a community:** a Block button on community pages (and "Block community" in the Joined menu) hides that community for the member only. Its posts and reposts leave every feed and search, the member leaves it, and the page shows a blocked state with Unblock. Blocked communities are listed with Unblock under Settings › Privacy and safety. Joining again lifts the block. Mods and owners can't block a community they run. Blocking people already existed (profile, post menu, chat) and now also keeps blocked people out of search.
- **RSS feeds:** `/c/<slug>/rss.xml` (public communities), `/@<handle>/rss.xml` (adults who allow search engines) and `/news/rss.xml`. Each feed has the 25 newest public items from one indexed query, cached at the edge for 15 minutes, with swear-masked text. Mature, held, removed and reposted posts, private communities and under-18 profiles are left out. Pages link their feed with `<link rel="alternate">`, and community About pages also show a visible link.
- **Community sorts:** Hot, Active (latest comment), New, Top and Controversial. Controversy is `(ups + downs) ^ (smaller / larger)`, written by the hourly hot-scores job next to the Top score. Top and Controversial look at the past month. The segmented sort control scrolls sideways on narrow screens.

## Done in the bug-hunt fixes, batch 2 (14 Dec 2026)
Batch 2 covers section 4 of `docs/reviews/bug-hunt-2026-12-14.md` (sign-in, onboarding, settings, account; MEDIUM and LOW). Tests: `tests/api/bug-hunt-2.test.ts`, plus additions in `tests/api/onboarding.test.ts` and `tests/api/builder.test.ts`. Migration `0015_bug_hunt_2.sql` (partial index for under-18 birth months).
- **Settings no longer undo each other:** every prefs write goes through one `prefsPatchStatement` (`src/lib/server/prefs.ts`, `json_patch` in a single UPDATE), used by Preferences, notification settings and onboarding step 2.
- **Theme follows the account:** the saved account theme applies on any device unless it is `system`; onboarding step 2 applies the picked theme straight away.
- **New preferences:** swear masking can be turned off by adults (forced on for under-18s), reduce motion, and a default feed tab used when the feed opens without a tab.
- **Privacy and safety page** (`/settings/privacy`): blocked, muted and hidden people with undo, muted words (up to 50, whole-word match in feeds and comments), who can mention the member (everyone or people they follow), and, for adults, whether search engines may show the profile (noindex and sitemap exclusion when off; default on).
- **Turning 18:** `promoteAdults` moves members whose birth month reaches 18 to the 18+ band at sign-in and in the daily reset job.
- **Onboarding follows** at step 4 now raise follower counts and notify the people followed. Step 3 offers "Check my repos" when the 30-minute import grant has run out (`/auth/<provider>/start?repos=onboarding`), and under-18 members who are not Builders see teen copy and cannot import builds (server returns 403 `builds_teen`).
- **Rate limits:** signed-in writes are limited per session (plus a looser per-IP cap), so people on shared wifi don't block each other; sign-in is limited per IP and provider, and the auth limit rose from 10 to 30 a minute. A rate-limited link or re-auth returns to the page it started from.
- **Small fixes:** "already linked" message on Settings › Sign-in, IST dates on the delete and data pages and the deletion email, delete confirmation accepts a leading `@`, mutes and suspensions only apply to active or cooling-off accounts and never shorten a running cool-off, a reclaimed handle that someone else now holds returns 409, and the weekly digest toggle is hidden until the digest is built.

## Done in the bug-hunt fixes, batch 1 (14 Dec 2026)
Source: `docs/reviews/bug-hunt-2026-12-14.md`. Batch 1 covers the Top 20, every HIGH finding and the Dec 13 items still present. Tests: `tests/api/bug-hunt-1.test.ts` plus additions in `tests/unit/http.test.ts`, `tests/unit/email.test.ts`, `tests/unit/notify-events.test.ts`, `tests/api/uploads.test.ts`, `tests/api/moderation.test.ts` and `tests/api/ship-friday.test.ts`. Migration `0014_bug_hunt.sql`.
- **Teen sign-up** is off in production again (`TEEN_SIGNUP_ENABLED: "false"`). Parent verification in production shows no "test step" wording and refuses until a real verifier exists.
- **Cool-offs end on time:** `loadSession` flips an expired cool-off back to active for the member, and the `moderation-recheck` and `daily-reset` jobs sweep everyone else (`endExpiredCooloffs`). During a running cool-off the profile shows "This account is suspended until <date>" instead of a 404. Cancel deletion restores the status the account had (running cool-off, waiting for a parent, onboarding) through `users.status_before_delete`.
- **Sessions:** the session cookie is re-issued when the session is extended, so active members stay signed in. New `/settings/sessions` lists devices with per-device sign-out and "Sign out everywhere else" (`DELETE /api/me/sessions`); security emails link there. An appeal-only session can leave through sign-in, sign-out and the legal pages.
- **Sign-in safety:** `safeNext` rejects paths that normalise to `//host`; a malformed cookie no longer 500s every page.
- **Settings:** Profile keeps unsaved edits in other fields when one field saves; Preferences lets members with fewer than 3 interests pick them (saves at 3).
- **GitHub repos:** the repo listing uses `affiliation=owner&visibility=public` (GitHub refuses `type` with `visibility`).
- **Posts and profiles:** `/bookmarks` (posts and news tabs); Pin to profile (`PUT /api/posts/:id/pin`, `users.pinned_post_id`); the Repost menu shows Undo repost; Share falls back to copying the link; editing keeps images and the build cover; the profile follower line reads "1 follower" and isn't a link; sitemap profile URLs use `/@handle` and leave out community-hidden posts; posts, builds and profiles have `og:title`/`og:description`; untitled post cards link to the post from the time.
- **One "on going live" routine:** a held post a moderator approves runs the same work as a post that is live at once (`publishApproved`: build count, Top score, feedback queue, Ship Friday, community activity, quote count, build mentions, followers' bells). Followers are notified only after the AI review, 10 at a time. Removing or deleting a queued build closes its Builder request, and only open requests block a new one.
- **Edits:** switching to Show & Tell counts against the 48-hour cooldown; a changed link clears and refreshes its preview; the post's community is re-read from the database. A discussion linking 11+ posts no longer fails.
- **Comments:** the comments API checks private-community membership and community bans; deleting a comment lowers the count; replies are capped at 10 per parent (50 in Continue thread) instead of 100 across the page.
- **Private communities:** members under an unexpired community ban can't read them.
- **Appeals with one admin:** the moderator who made a decision may review its appeal with a written justification of at least 30 characters (`moderation_actions.self_review`); the modlog shows "Reviewed by the same moderator"; the appeal page and suspended page say Cleed currently has one admin; the admin dashboard shows appeals open for more than 7 days. An upheld Track A appeal confirms the ban, so the 72-hour auto-lift leaves it.
- **Community mods:** nobody bans the owner or a site admin from a community, only the owner bans another mod, mods can't unlock a thread an admin locked, and only the owner archives (an admin archive or removal stays until an admin lifts it).
- **Uploads:** a `media_uploads` link table records every uploader of an image, so a second member who uploads the same bytes can use them in posts, comments, chats and Discover. The link table is keyed by hash and member only, so it works the same whether bytes live in R2 or in D1.
- **Messages:** declining a request no longer shows the sender "Seen" (clear chat neither); the decliner sees "You declined this request" with Accept, and starting a chat with the requester accepts it. DMs never go to Discord webhooks. Chat and bell badges refresh after reading.
- **Notifications:** muted members don't ring the bell; the outbox is claimed atomically so two flushes never send a row twice, and the 10-minute push slot is taken before sending; items a member turned off after they were queued are dropped; a bundle of items for different pages opens `/notifications`; following again within a week doesn't notify again. The service worker claims open tabs and opens a new window when it can't navigate one.
- **Jobs and email:** `daily-reset` runs each step on its own, so one failure doesn't stop DM retention or media expiry; one bad address no longer stops the inactivity reminders. One shared email validator (`isEmailAddress`) accepts apostrophes and punycode TLDs.
- **Ship Friday:** Mature builds are left out, and only votes and ratings given before the week closed count.
- **Profiles API:** `/api/users/:handle/*` serves only active members (and the member themself). Hidden career sections stay out of the profile header.
- Not changed: re-uploading a DM image as public still marks the stored image public. The second uploader holds the same bytes, so nothing private leaks; changing it would stop that member using their own upload publicly.

## Done in the launch work on cleed.fyi (13 Dec 2026)
- **Part A, domain (PR 21):** the site is served at https://cleed.fyi. Requests to `cleed.qxmcu.workers.dev` get a 301 (308 for writes) to the same path on cleed.fyi, except `/api/health`. `sendEmail()` sends through Resend from `noreply@cleed.fyi` and falls back to the dev outbox when the key is missing or Resend fails. A live security test email was accepted by Resend. Legal pages 1.3; landing copy no longer leads with AI.
- **Part B, scheduled jobs (PR 22):** a `cleed-cron` Worker with three Cron Triggers calls the signed `/api/jobs/*` endpoints through a service binding (notifications, moderation recheck, grievance escalation, DM compaction, ban sync, Top scores, daily reset, Ship Friday). GitHub Actions keeps news ingest, exports, digests and builder checks. Every cron job was seen running live with source `cron`. `/admin` has a Scheduled jobs card that marks late jobs.
- **Part C, fixes (PR 23):** QR codes on Trusted colleague invites (`qrcode-generator`, loaded on demand); GIFs come only from GIPHY, and the Privacy Notice says GIPHY sees viewers' IP addresses; a "Show GIFs only after a tap" setting, on by default for under-18s; AI slop labels at 15 marks are shown only to the author and moderators until a moderator confirms them. Legal pages 1.4.
- **Part D, review (PR 24):** `docs/reviews/full-review-1.md`. Fixed: a daily cap on work-email codes, bounded group-chat write fan-out, and a 3-day window for hourly Top scores. Teen sign-up is on in production. New README.
- **Part E, Phase 8 launch hardening:**
  - SEO: every page gets a canonical URL, `og:url`, `og:image` and `og:site_name` on the public origin (pages with their own keep theirs); `/sitemap.xml` lists public posts and builds, adult profiles, public communities and news items (cached for an hour); `robots.txt` keeps private areas out and points at the sitemap. Profiles already have JSON-LD; Mature, held and teen pages stay noindex.
  - New pages: `/status` (whether background jobs are running, from the job run log) and `/changelog` (`content/changelog.md`). About links both pages.
  - Accessibility: axe (WCAG 2.1 A/AA) runs in Playwright on `/`, `/about`, `/promises`, `/status`, `/changelog`, `/news`, `/c` and `/legal/privacy`, in Dark and Paper, at 360, 768 and 1440 px (`tests/e2e/launch.test.ts`). It found low contrast on the dimmed landing chapters; inactive chapters now use the muted text colour instead of transparency.
  - Performance (local `vite preview`, gzip): JS on `/` 125.7 KB, `/news` 100.9 KB, a post page 130.3 KB, a build page 130.4 KB, all under the 150 KB budget. Layout shift 0 to 0.019. LCP was 0.2 to 0.4 s unthrottled; a throttled-4G run on the live site is still to do.
  - Edge case found: a post with an empty slug looped between `/p/:id/` and `/p/:id`. `postUrl` now leaves an empty slug out (`tests/unit/post-url.test.ts`).
  - Dependabot: weekly grouped npm and GitHub Actions updates (`.github/dependabot.yml`).
  - Analytics: D1 funnel counters only. Cloudflare Web Analytics is not added, because the spec forbids any analytics script.

## Beta checklist (things only the owner can set up, in order)
1. **GitHub secret scanning and push protection:** repo Settings › Code security › enable both. The build session can't change repo settings.
2. **Admin alerts:** link Telegram and turn on push for the founder account, so admin sign-in alerts arrive (Zero Trust was dropped, 15 Dec 2026).
3. **Image bucket lifecycle:** in Backblaze, set the bucket's lifecycle to "Keep only the last version" (hidden files deleted after 1 day), so deleted images are gone from storage within 7 days as the Privacy Notice says. Images are served from `cleed.fyi/media/`; no media domain is needed.
4. **GIPHY:** create a GIPHY API key and add it as the `GIPHY_API_KEY` Worker secret.
5. **Parental verification (Rule 10):** pick a verification provider before 14 May 2027 and wire it into `ParentVerifier`.
6. **Resend:** check the Resend dashboard shows the test email as delivered, and that SPF and DKIM for `cleed.fyi` are verified.
7. **Push on Android:** test a push notification on a real Android phone.
8. **Billing alert:** set a Cloudflare usage notification so free-tier limits are noticed early.
9. **CSAM scanning:** turn on Cloudflare's CSAM Scanning Tool for the media domain once R2 is live.

## Done in the add-ons PR (13 Dec 2026)
All eleven items in `docs/last-minute-add-ons.md`, in one PR (migration `0011_addons.sql`):
- **Global interests:** 44 topics in four groups, up to 20 per member; News briefs use the same list.
- **"AI slop" marks:** post menu, one per member, undoable, accounts 7+ days old, label at 15 marks; "Used AI, needs improvement" with a be-kind tooltip for authors under 18.
- **Reposts and quote posts** for posts, builds and news: reposts show in Following with "X reposted"; quotes embed the original; authors are notified.
- **Private communities:** invite-only, hidden from the directory, search, profiles and main feeds; hashed invite links (7 days, 100 uses) from Mod tools; `/c/invite/<token>`.
- **Photos and GIFs in comments and chats:** one photo (alt text required) or GIF per comment; a GIF button in every chat; the Cleed GIF set curated at Admin › GIFs; GIF uploads through `/api/upload?kind=gif` (≤ 200 KB, magic bytes). Teen chats take GIFs from the Cleed set only. All behind `UPLOADS_ENABLED`.
- **Build discovery** at `/discover`: listings with tagline, description, repo and live links and a 256 px square logo; upvotes; Today, Week, Month, All time and New boards; anti-gaming limits.
- **Group chats:** Messages › New group, community groups (open to members with a Join button on the community page, or private), owner and mod roles, invitations through Requests, up to 250 people, no mixing of under-18s and adults.
- **Chat storage limits:** chat uploads expire after 30 days (file deleted from R2, "Photo expired" in the chat); messages older than 90 days are packed every 15 minutes into gzip-compressed, encrypted blocks of 100 that stay readable (new `dm-compact` job in `scheduled-jobs.yml`).
- **Legal:** Privacy Notice, Terms, Retention and Teens updated to 1.2 (required version unchanged at 1.0).
- **Tests:** `tests/api/addons.test.ts`, `addons-media.test.ts`, `groups.test.ts`, `chat-storage.test.ts`; Playwright flows in `tests/e2e/addons.test.ts`.

## Decisions to review (add-ons PR, 13 Dec 2026)
- The upload rule in CLAUDE.md says WebP, PNG and JPEG only; GIF is now also accepted, but only with `?kind=gif` (comments and chats).
- GIPHY for GIF search, at the owner's request in chat, as an exception to the no-third-party rule: only search words go from the server to GIPHY, and only GIF images load from media.giphy.com (CSP `img-src`). Under-18s get G only. Needs a `GIPHY_API_KEY` Worker secret (free key from developers.giphy.com); without it, only the Cleed GIF set shows. The picker shows "Powered by GIPHY".
- Build discovery logos stay at the 200 KB upload cap rather than the 1 MB that was asked for; a 256 × 256 WebP is far smaller.
- New members of a group see messages from when they joined, not the history before.
- Archived (90+ day) messages are read-only: no edits, reactions, replies or "delete for me".
- Uploaded photos in chats can't be reused publicly; uploading the same file on a public page makes it public and it is then kept.

## Done in Part E, direct messages (13 Dec 2026)
- Private 1:1 messages at `/messages`, with a chat icon and unread badge next to the bell. Message requests come first: the receiver sees Accept / Decline / Block / Report and nothing more from the sender until they accept. Senders get 5 requests a day. First messages from accounts under 7 days old get an AI spam check.
- Chat features: text, links with the safe unfurler, 6 reactions, reply-to, edit within 10 minutes, delete for me or for both, read receipts (Settings › Messages, both people must have them on), typing indicator, mute, optimistic sending with a Retry / Delete state, and a list that stays pinned to the bottom and keeps its place when the phone keyboard opens.
- Storage: messages live in D1 (migration 0010), encrypted at rest with DATA_KEY. They aren't end-to-end encrypted, and the Privacy Notice says so. Live delivery comes from a second Worker, `cleed-dm` (`workers/dm`), with one hibernating SQLite Durable Object per conversation. It relays only "changed", "typing" and "read" pings, never message text, after a single-use ticket from the main Worker. Chats fall back to polling (8 s while open) when the relay can't be reached. CI deploys `cleed-dm` before the main Worker.
- Teen rules: adults and under-18s can't message each other except through a Trusted colleague. Teens message only teens they mutually follow, or their Trusted colleagues. Links and photos are off in teen-only chats, and every new teen chat shows the safety notice. Mixed chats get no photos, link previews only, a permanent safety banner, and an AI check on every message. Grooming-type signals (other apps, photos, secrecy, meeting up, gifts or money) go to the mod queue as high priority, and reports from teens are always high priority.
- Trusted colleague: only a teen can create an invite. It's a single-use link that expires in 24 hours (Settings › Messages). Teen↔teen pairs are active right away. Teen↔adult pairs need approval from the parent who gave consent, through an emailed link (dev outbox for now). Parents see names only and can remove anyone. Each teen can have up to 10, and a teen can remove one silently at any time. There's a help page at `/help/trusted-colleague`.
- Reports: a report of a message or a conversation stores encrypted copies of the reported messages plus the 10 before them. Moderators open those copies only from the report in the queue, and each opening is logged in the modlog without content. Block stops contact both ways and closes live sockets.
- Retention (daily job): messages are deleted 30 days after both people delete them, and empty conversations go too. Evidence for closed reports is deleted after 180 days, along with expired invites and parent links.
- Legal: a DM consent checkpoint (`dm_terms` 1.0) plus Messages sections in the Privacy Notice, Terms and Community Guidelines (1.1). Teens, Retention and the Trusted colleague help page are updated too. The required version stays 1.0, so nobody is blocked.
- Tests: 25 API tests (`tests/api/dm.test.ts`) and Playwright flows (`tests/e2e/dm.test.ts`) at 360, 768 and 1440 px. The flows cover request → accept → chat → react → report → block, and the teen rules.

## Decisions to review (Part E, 13 Dec 2026)
- Trusted colleague invites are a link with Copy and Share only. A QR code needs a new dependency, which wasn't added.
- Photos in DMs stay off until R2 and `UPLOADS_ENABLED` are set up. When they're turned on, the media origin needs adding to the CSP `img-src`.
- The relay Worker isn't reachable from `vite preview`, so the e2e tests run in polling mode. The relay is covered by the API tests with a fake binding.

## Done in Phase 7, official communities (13 Dec 2026)
- Migration `0009_communities.sql` seeds the ten launch communities picked in chat: c/technology, c/programming, c/ai, c/cybersecurity, c/opensource, c/builders, c/design, c/asktech, c/careers and c/memes, each with 2–3 rules and no owner (Cleed's admins moderate them). It adds `communities.allowed_types` and indexes for the directory sorts and community Hot/New/Top.
- `/c` directory: search, Most active / Newest / A–Z, category chips, community cards with Join, and "Create a community" for eligible members (others see why not).
- `/c/:slug`: banner, name, one-liner, member and weekly post counts, Join / Joined (Mute, Leave), Share, notification level (All posts, Highlights, Off), Mod tools for mods; Posts (Hot, New, Top, up to 3 pinned) and About (description, numbered rules, mods, created date, modlog). States: archived (read-only), banned from the community, the one-time 18+ notice for Mature-enabled communities, empty, error.
- "Post in …" opens the editor with the community picked and its rules in a collapsible box. Posting checks the community's allowed flairs, post types and Mature setting, as well as archive and bans. Community-only posts stay out of the main feed; "Also share to main feed" adds them.
- `/c/new` (flow 9): name and address, one-liner, description, category, banner colour and motif, up to 10 rules with Move up / Move down, allowed flairs and post types, Mature, a preview, then the unticked Moderator Agreement (checkpoint 12, recorded with v1.0). Behind `COMMUNITY_CREATE_OPEN` (`"false"` in `wrangler.jsonc`): admins only now; when on, adult Builders with 100+ karma and 30+ days, up to 3 owned.
- Community mod tools, community rules in the AI rubric and Escalate to Cleed were already in place from Phase 4 and are covered again by the new tests.
- Tests: `tests/api/communities.test.ts` (7, including a mod can't act outside their community and the flag-off refusal) and `tests/e2e/communities.test.ts` (browse, join, post with rules, create with the agreement) at 3 widths.

## Decisions to review (Phase 7, 13 Dec 2026)
- The 10 categories used for chips are Technology, Programming, AI, Security, Open source, Projects, Design, Help, Careers, Fun, Regional and Other.
- "All posts" notifications for new community posts are saved as a setting but not delivered yet: delivering them means fanning out to every member, which needs a queued job to stay within the free plan.
- Mute keeps the member in the community and turns its notifications off; it doesn't hide its posts from the main feed yet.

## Done in Phase 6, News (13 Dec 2026)
- Migration `0008_news.sql`: `news_topics` (one row per topic, kept in step by triggers) for indexed filter chips and For you, `news_hidden` for "Less like this", `news_items.slug`, `news_sources.credit` and `last_item_at`, `users.news_synced_at`, and the seeded allowlist: Tier A PIB, GOV.UK, CISA, GitHub Advisory Database, arXiv cs.AI and cs.CR; Tier B GitHub, Cloudflare, Google Developers, OpenAI, Mozilla Hacks, Rust, Python, Node, The Hindu, BBC, Ars Technica, The Verge and the Hacker News front page. Admins edit the list in `/admin/news-sources`.
- `.github/workflows/news-ingest.yml` runs `scripts/news-ingest.ts` at :12 and :42 every hour: it asks the Worker for the enabled sources (`/api/jobs/news-sources`), fetches and parses each feed (RSS, Atom, and the GitHub Advisory REST API), and POSTs signed batches of up to 20 items to `/api/ingest`, then calls `/api/jobs/news-prune`. Only the feed excerpt leaves the job for Tier B sources. A weekly heartbeat commit (`.github/heartbeat`, `[skip ci]`) keeps the schedule from being disabled.
- `/api/ingest` (HMAC with `JOBS_HMAC_KEY`, 5-minute window) dedupes by the SHA-256 of the canonical URL, tags 1–3 topics (source topic, keywords, AI), writes ≤ 60-word Tier B briefs with Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`, feed text inside delimiters, JSON schema checked, invalid = no brief), stores body text for Tier A only, and records failing sources (items keep their last version). Items older than 30 days without discussions are deleted.
- `/news` and `/news/for-you`: For you (members, default), Latest, Most discussed; chips All, India, AI, Security, Web, Open source; news cards with Read / Read at source, Discuss, bookmark and "Why you see this" with "Less like this". For you ranks the last 7 days by topic match × freshness × source weight × discussion boost.
- `/news/:id/:slug`: Tier A reader with source and licence credit; Tier B headline, excerpt, "AI summary — can be wrong" and Read at source; both list Cleed discussions. Discuss opens the editor as a Discussion with the news card attached; the post page shows the card and the item counts it.
- Learn from what I read (adults who turned it on): opens and Discuss clicks are tallied in the browser and synced once per session (+0.05 per open, at most +0.25 per topic per sync). Teens never get learning, and "Less like this" only hides the item for them.
- Settings › Preferences now edits interests (at least 3); kept topics keep their learned weight.
- Tests: `tests/api/news.test.ts` (14, including "no Tier B row ever stores body text" and "For you changes when interests change") and `tests/e2e/news.test.ts` at 3 widths.

## Decisions to review (Phase 6, 13 Dec 2026)
- Anthropic is not seeded: it publishes no RSS feed. It can be added from `/admin/news-sources` if one appears.
- GOV.UK, BBC and The Verge default to the Startups topic and Ars Technica to Hardware; keyword and AI tags add more. These can be changed per source.
- Feed URLs were picked from each publisher's documented feed and could not be fetched from the build container; the first scheduled run shows each source's result on `/admin/news-sources`.
- The read sync only re-weights interests a member already picked; it never adds new ones.

## Done in Phase 5, legal and teen consent (13 Dec 2026)
- **Policy pages**: 18 in all. The new Transparency Report (`legal/transparency.md`) is shown at `/transparency` with live monthly counts for the last three months (actions by type, AI-flagged actions and how many were overturned, grievances and notices received and resolved), cached for a day.
- **Teen path** (Key user flow 2) behind `TEEN_SIGNUP_ENABLED` (`"false"` in production in `wrangler.jsonc`, `"true"` in local dev and tests):
  - Step 1 asks for a parent or guardian's email when the birth month and year give 14–17. The teen's own email is refused. The account is created as `awaiting_parent` (read-only, with a global banner).
  - The parent gets a single-use link valid 7 days (dev outbox). The waiting screen at `/consent/waiting` has Resend (3 a day, IST) and Change email; each resend replaces the link.
  - `/consent/:token` shows what Cleed is, what data is kept and what's different for teens, then checkpoint 6 (two boxes) and the verification step. Approve records `parent_consent` with its method, and the teen continues onboarding. Decline or expiry deletes the account and data; the teen sees "Your account wasn't approved" on the next visit.
  - Verification is behind `ParentVerifier` (`src/lib/server/consent/verifier.ts`). Only a development stub exists (TODO for the Rule 10 method); it refuses to run when `APP_ENV` is production.
  - Teen restrictions enforced on the server: no Mature, no personalisation, swear masking on (onboarding step 2 and Preferences), no Builder check at sign-up.
- **Consents**: Settings › Your data lists every consent with version and date, with Withdraw on optional ones (personalisation, Mature, Telegram, Discord, push, LinkedIn import). Required ones point to Delete account. Preferences now has Show Mature posts and Learn from what I read (adults only), each recorded when turned on or off.
- **Terms updated** (checkpoint 15): `src/lib/shared/policy.ts` holds the current and required Terms and Privacy versions. A member below the required version sees a blocking dialog with the changelog bullets and Accept, Export my data or Delete account; posting is refused on the server (`policy_update`) until they accept.
- **Re-sign-in** (checkpoint 16): export and delete need a sign-in with a linked provider on the same session within 10 minutes (`/auth/:provider/start?reauth=data|delete`, `sessions.reauth_at`), recorded as an `account_action` consent row.
- **Export** (Key user flow 11): a link valid 7 days goes to the bell and email; one a day. Opening `/export/:token` while signed in builds the ZIP in the browser (profile, posts as JSON and Markdown, comments, feedback given and received, settings, consents) from paged JSON (25 per page).
- **Delete account** (Key user flow 12): type the handle, status `deleting`, signed out everywhere, email; signing in during the 14 days opens `/settings/delete` with Cancel deletion. The daily job wipes accounts after 14 days: posts and builds deleted, comments on other posts become "[deleted]" with the text erased, image references dropped.
- **Grievances and copyright** (checkpoints 13, 14): forms on `/legal/grievance` and `/legal/copyright` (all boxes unticked), deadlines per the takedown table (2 h, 3 h, 36 h, 72 h, 7 days), complainant email encrypted. Admins get a `legal_alert` by bell, push and Telegram at once (quiet hours ignored), repeated every 15 minutes until acknowledged (`grievance-escalate` job). The admin Grievances page shows acknowledge and deadline countdowns, and Emergency hide works on a pasted `/p/…` link.
- **Rules reminder** every 3 months: a dismissible banner for visitors, and an email from the daily job for members who haven't visited in 90 days.
- Migration `0007_legal.sql` (additive). Checks: `pnpm check` 0 errors, `pnpm lint` clean, Vitest 337 passed, Playwright 181 passed and 5 skipped at 360/768/1440.

## Decisions and copy to review (Phase 5, 13 Dec 2026)
- **Export storage**: the spec says GitHub Actions builds the ZIP into R2. R2 is not enabled, so the ZIP is built in the member's browser from the 7-day link instead; nothing is stored. Switching to Actions + R2 later only changes `/export/:token`.
- After the parent approves, the teen's status becomes `onboarding` (steps 2–5), then `active` at the end, rather than `active` straight away.
- Grievance and copyright forms have no Turnstile yet; they are rate-limited per IP.
- New copy without a spec source: the parent email text, the waiting and parent pages, the verification stub text, the Your data and Delete pages, the rules reminder banner and email, the grievance and copyright form labels, the transparency page labels, the "We updated our terms" dialog.
- Push on Android: the deploy log shows `VAPID_PRIVATE_KEY` was already set, so the earlier guess (missing key) was wrong. The error codes added in the fixes pass are the next step to find the cause.

## Done in the fixes pass after Phase 4 (13 Dec 2026)
- **Moderation queue redesign** (`/admin/queue`): one screen per decision with the content, reports grouped by reason with counts and notes, private AI labels, the member's strikes and history, and a Track A countdown, all on one panel.
  - Filters: All, Reports, AI flagged, Held, Appeals, Track A awaiting (with a countdown), Legal. Reports from teens and urgent reasons (self-harm, doxxing, malware, sexual content, harassment) sort first (`reports.priority`, migration `0006_triage.sql`).
  - One tap each: Approve, Hold, Warn, Strike (next Track B step shown). Remove and Track A ban ask once in a confirm sheet. Rule, track and member message are pre-filled from the report reason and AI label and stay editable under "Edit details".
  - Every action except a ban waits 10 seconds with Undo before it is sent (flushed with `keepalive` if the page closes); the next item opens straight after.
  - Bulk select (10 per request) for spam waves: Approve, Hold, Remove. Desktop shortcuts: A, H, R, S, J/K, X.
  - The same panel opens in a sheet from the ⋯ menu ("Moderate") on any post, comment or profile for admins and that community's mods.
  - Taps for "handle a report": before, about 7 plus typing a reason (queue → item → action → rule → reason → Apply → back); after, 2 (Track A ban → Ban now) or 1 (Approve), measured in `tests/e2e/triage.test.ts`.
- **Track A and member reports**: decisions now accept profile targets (`user:<id>`), so a reported member can be warned, struck or Track A banned. Content-only actions are refused on profiles. A second moderator confirms from the Track A filter or lifts the ban at once (`POST /api/admin/lift/:id`).
- **Moderation notifications**: admins (and a community's mods for its reports) get a grouped "New report to review" bell plus push and Telegram per their settings (new event `mod_report`, moderators only in Settings). Members get a bell plus push for every warning, strike, hold, removal, ban and appeal outcome, banned members included; ban and suspension emails still go to the outbox.
- **Push errors**: every failure now shows a short code (for example `PUSH-SUB-ABORT`, `PUSH-SAVE-503`, `PUSH-SEND-403`). The server answers `503 push_not_configured` when `VAPID_PRIVATE_KEY` is missing (previously a 500), logs `push_failed` with the push host and status for `wrangler tail`, deletes subscriptions the push service rejects, and the browser resubscribes once when the VAPID key changed. CI creates `VAPID_PRIVATE_KEY` once if it is missing (never rotated or printed).
- **Search** (`/search`): Top, Posts, Builds and People tabs over the FTS5 tables, keyset pages of 25, suggestions, recent searches kept on the device, empty and error states, `noindex`. Hidden, removed, unlisted, community-hidden and (unless allowed) Mature items are left out.
- **Right rail** on Home, community and News pages for signed-in members only: three cards per visit from a feature tip, Ship Friday status, trending posts, latest news and suggested people (none for teens). Shared parts are cached 10 minutes in the Cache API. Hidden on phones; below the feed on tablets.
- Checks: `pnpm check` 0 errors, `pnpm lint` clean, Vitest 318 passed, Playwright 163 passed at 360/768/1440.

## Decisions and copy to review (fixes pass, 13 Dec 2026)
- "Warn" records a nudge (no strike, not appealable); "Strike" applies the next Track B step.
- The undo window is 10 seconds (the spec's toast table says 8 s for undo toasts); bans have a confirm sheet but no undo.
- New copy without a spec source: the rail's feature tips, "New report to review" / "N new reports to review", "A moderator made a decision on your account", the push error messages and codes, the search empty state ("No results for ‘x’" / "Check spelling or try a broader word.").
- Urgent report reasons that raise priority: self-harm, doxxing, malware, sexual content, harassment.

## Done in Phase 4 (13 Dec 2026)
- **AI review**: a `ModerationProvider` interface with Workers AI adapters for Llama Guard 3 8B and the rubric model (`@cf/meta/llama-3.1-8b-instruct-fast`), deterministic local fixtures, schema validation (invalid output goes to human review), a daily Neuron budget reserved in D1 before each call, and a retry backlog. Groq fallback exists but is off (`GROQ_MODERATION_ENABLED=false`). Hostname blocklist; Google Safe Browsing when `SAFE_BROWSING_KEY` is set.
- **Labels and suggestions**: private labels for authors and moderators, a flair suggestion the author decides on, the comment tone nudge and the editor's Mature suggestion. Spam can be held. Automatic hiding is limited to malware, CSAM and doxxing; account sanctions are human only.
- **Admin console** (`/admin/...`) and community moderation (`/c/:slug/mod`), with the admin role checked on every page load, form action and `/api/admin/*` route on the server. (15 Dec 2026: Cloudflare Access dropped; admin tools now also need a sign-in within 24 hours.)
- **Track A** (immediate human removal and ban, 24-hour confirmation, unconfirmed bans lift automatically) and **Track B** (warning, 24-hour mute, 7-day suspension, ban; strikes expire after 90 days without a new one). Independent appeal review; a successful Track B appeal removes the strike and restores content.
- **Appeal-only sign-in**: a banned member re-verifies an already linked provider and gets a 30-minute credential for one decision. It can open `/appeal/:id` (and the page data SvelteKit reloads after the form), read `/api/appeals/:id` and submit one appeal; every other route answers 403.
- **Public modlog** (`/modlog`, `/c/:slug/modlog`): action, public rule, date, AI-flagged and appeal outcome only. No usernames, content, evidence or notes.
- **Migration `0005_moderation.sql`**: additive (new columns with defaults, new STRICT tables, indexes for every new query); an upgrade test applies 0001–0004 with seed data first.
- **Optional settings**: `SAFE_BROWSING_KEY`, `MODERATION_DISCORD_WEBHOOK`, `CF_ANALYTICS_TOKEN`, `CF_ACCOUNT_ID` and `CF_D1_DATABASE_ID` may be missing. Link checks then use the blocklist only, queue alerts are skipped, and the Worker-request and D1 usage cards read "Not configured".
- **Live Workers AI check** (13 Dec 2026, benign fixtures through the account API): Llama Guard returns either the string `"\n\nsafe"` or, with `response_format`, `{ safe, categories }`; the rubric model returns an already-parsed JSON object. Both parsers accept these shapes (unit-tested). Measured Neurons: Llama Guard about 9 per short post and 48 per 4,300 characters; the rubric about 4 and 7.6. The estimate in `estimateNeurons()` now follows these figures (it previously counted about half).
- Fixes during review: the appeal page's post-submit data reload was blocked by the appeal-only route check; added tests for encoded and traversal paths.

## Done in Phase 3 (13 Dec 2026)
- **Build page** (`/b/:id/:slug`): cover or illustration, status chip, build score, hub link, confirmed collaborators, links and stack chips; owner bar (edit, status, collaborators with invite/accept/decline/leave, delete, pin to profile, private feedback, request feedback); feedback panel (rating bars, "Would use it", top 3, all-feedback page with sort and rating filter); devlog timeline and "Posts that link this build".
- **Feedback**: quick and full forms, one per person per build, edits within 7 days, Helpful (karma, queue credit, undo within 24 h), one author reply, private feedback, the feedback queue (2 credits queue a build; it leaves after 3 full reviews or 14 days). Bayesian build score `log2(1 + max(0, upvotes)) + (5·siteAvg + Σr)/(5 + n)` with unit tests.
- **Project hubs** (`/hub/:slug`): create from the editor, follow, add existing posts, archive, timeline with keyset paging.
- **Editor**: cover image behind the uploads flag, hub picker, live link preview through the safe unfurler.
- **Profile record layout fix**: the Shipping and Feedback records sit beside the portfolio content when the profile column is wide enough and stack below it at narrower widths.
- **Portfolio profile** (`/@handle`): header with Craft rank and header picks, featured builds with drag and arrow reorder, tabs Builds · Posts · Career · Skills · Feedback · Marks, side blocks (shipping record, feedback record, stack, communities), customise sheet (accent, motif, blocks), print-CSS PDF, JSON-LD (none for teens), handle history redirects.
- **Career**: 8 sections with add, edit, delete (undo), reorder, per-entry visibility, header picks, master and section toggles, linked builds, organisation suggestions, "Self-reported" note; work-email verification (domain + HMAC, 12-month expiry; hidden in production while email is the dev outbox).
- **Edit profile fix**: optional career fields receive form defaults when settings opens and when a saved draft is restored.
- **LinkedIn import**: browser-only ZIP/CSV parsing of the 7 files, review screen, save selected, re-import diffing; unit tests with broken rows.
- **Skills**: max 5 (the server rejects a 6th), optional level, "used in N builds".
- **Marks and Craft rank** from builds and helpful reviews; thresholds in `src/lib/shared/progression.ts`.
- **Ship Friday**: automatic entry (Builders with 2 helpful full reviews that week, first build posted Friday 00:00 – Sunday 23:59 IST, one each), `/ship-friday` board with eligibility progress, `/ship-friday/:week` results, landing top 3, and the Monday 10:00 IST scoring job (`POST /api/jobs/ship-friday`, votes from accounts under 7 days removed, top 5 get the Mark, +25 karma and a bell; idempotent).
- **Becoming a Builder** (`/verify-builder`): GitHub/GitLab re-check through OAuth (`?repos=verify`; links the account if it belongs to no one), Behance/Dribbble/itch.io bio codes checked by an Actions job (`scripts/builder-checks.ts`, every 15 minutes), personal-site `cleed-verify` meta tag checked at once by the safe fetcher, manual queue status. Legal checkpoint 9 (`builder_fetch`) recorded per check.
- **Repo sync** on Settings › Connections: re-check (`?repos=sync`), list public repos with imported ones marked, import new ones as builds.
- **Policy pages**: 16 pages at `/legal/:page` plus `/promises`, from versioned Markdown in `/legal` (version, effective date, changelog, "What changed"), each with a "DRAFT — needs legal review" banner; `/legal` index; `/.well-known/security.txt`.
- **Theme and landing**: signed-out visitors follow the device theme (System) with no switch; members keep Dark as the default and pick a theme in the avatar menu or Settings › Preferences (saved to the account). The landing page has no left nav, bottom bar or rail.
- Checks: `pnpm check` 0 errors, `pnpm lint` clean, Vitest and Playwright results in the Phase 3 pull request.

## Decisions (Phase 3, 13 Dec 2026)
- Craft rank thresholds (builds shipped / helpful reviews given): Apprentice 0/0, Maker 1/2, Craftsperson 5/10, Master 15/40. Marks: First Ship 1, 5 Ships 5, 10 Ships 10, Helpful Critic 10 helpful, Mentor 50, Early Member first 500. All in `src/lib/shared/progression.ts`.
- Ship Friday entry is automatic for eligible Builders; there is no Enter button.
- The feedback queue: a build leaves after 3 full reviews or 14 days.
- Scheduled jobs are now five: notification outbox, ban-list sync, daily reset, Ship Friday scoring, Builder bio checks.

## Decisions (Phase 1 review, 12 Dec 2026)
- Report reasons approved; added to the spec's Report dialog row.
- Badge tooltip and Mark "how to earn" wording in `src/lib/shared/catalog.ts` approved.
- System page illustrations approved: 401 uses "welcome", 403 "glass-box", maintenance "server-error".
- YouTube: link card only, never embedded; the CSP stays without `frame-src`.
- Analytics: server-side D1 counters only, no client script.
- Scheduled jobs (daily counter reset, ban-list sync, notification outbox) run in GitHub Actions and call HMAC-signed Worker endpoints.
- R2 is not enabled yet. The upload pipeline is built behind `UPLOADS_ENABLED=false`; upload controls stay hidden until the flag is on. (15 Dec 2026: replaced by Backblaze B2; the flag is on.)

## Decisions (Phase 2 plan, 12 Dec 2026)
- Karma (as built in `src/lib/server/content/votes.ts` and `builds.ts`): +1 per upvote received, −1 per downvote received, +10 for a full review marked Helpful, +15 for an accepted answer, +25 for a Ship Friday top 5; self-votes and votes from accounts under 24 h earn nothing; upvotes add at most 50 karma a day (IST); never below 0; vote weight `1 + log10(karma + 1)`; downvoting needs 50 karma.
- `marked` (56.9 KB) approved; it runs on the server only. highlight.js is self-hosted, lazy and limited to common languages.
- Llama Guard writes `ai_labels` only and never acts.
- Phase 2 ships three settings pages: sign-in methods, notifications, connections.
- Tests use the stub server; no localhost OAuth apps.

## In progress
- News: the first ingest run (13 Dec 2026) stored items from 15 sources. PIB returns HTTP 403 to GitHub's runners and needs another feed address or a disable on `/admin/news-sources`. arXiv cs.AI and cs.CR returned empty feeds (arXiv publishes no announcements at weekends); Mozilla Hacks had nothing newer than 30 days. Tier B items beyond 10 per call were stored without a brief in that run; ingest now stores at most 10 new Tier B items per call (the rest wait for the next run) and spends spare brief capacity on older items that have none.
- Push on Android Chrome: not solved yet. `VAPID_PRIVATE_KEY` is set in production; the UI now shows a short error code to narrow it down. Real delivery on a phone still needs a check, and `wrangler tail` needs a Cloudflare API token, which the build session does not have.
- Teen sign-up is on in production (john, 13 Dec 2026). The Rule 10 parental verification step is still the stub in `ParentVerifier`; a provider has to be chosen before 14 May 2027, when the DPDP rule applies.
- Phase 4 production checks still open:
  - Optional secrets: `SAFE_BROWSING_KEY`, `MODERATION_DISCORD_WEBHOOK` (then check one queue alert arrives), `CF_ANALYTICS_TOKEN` (Account Analytics Read), `CF_ACCOUNT_ID`, `CF_D1_DATABASE_ID`; a Cloudflare usage alert.
  - Compare the admin Neuron estimate with the Workers AI dashboard after a day of real traffic; confirm the budget resets at 00:00 UTC and the backlog drains.
  - A confirmed Safe Browsing malware match, cached-feed removal after a hide, and actual Worker and D1 usage on the dashboard cards.
  - With production test accounts: the Mature filter, private labels, mobile Emergency hide, the 24-hour Track A deadline, and the appeal-only sign-in with a linked provider.
  - Appeal email and the separate CSAM image scanner are still open; uploads now run on Backblaze B2.

## Deferred from Phase 2 (spec items not built yet)
- The build page's version history.
- Repo sync's "auto-draft devlogs from releases" toggle (Settings › Connections): needs a draft post state or a release job; not built.
- Signed-in home: the Ship Friday top 3 and "Needs feedback" side blocks.
- Following merges at most 100 follows per page; above about 35 follows a page costs more than 100 rows. A fan-out timeline table would fix it.

## Open questions
- **Leaderboard (16 Dec 2026):** set without a spec source, pending review: the 3-upvote minimum to hold a top-4 place, hourly sampling of who holds it, the badge wording ("Top 4 · all time", "Top 4 · week of 14 Dec 2026"), and that AI-flagged fields block the save with no "submit anyway" (a wrong flag can only be worked around by rewording). Listing text still gets no Llama Guard safety check, as before; admins can take listings down.
- **Custom feedback forms (16 Dec 2026):** form titles, questions and answers are not run through the AI safety check and forms have no Report button; answers are private to the author and the public form shows only the author's own text. The name "Feedback form" sits next to the structured build feedback, which may confuse; a rename (for example "Survey") is open.
- **Redesign follow-ups (16 Dec 2026):** `retention.md` keeps security logs 180 days, but the DPDP Rules 2025 ask for at least one year once they apply (about 13 May 2027); the purge job and the page need a decision. `grievance.md` still needs the Grievance Officer's name, email and address before launch. Kept on purpose pending a decision: `legal/brand.md` (AGPL licence), Promise 4 "Cleed is open source", the GitHub advisories channel in `security.md` and the `security.txt` contact.
- **Counts format**: Indian grouping (1,00,000) everywhere, as the microcopy rules allow.
- **FTS**: 4 external-content FTS5 tables (posts, builds, users, news) instead of one, so each search tab uses its own index. A `post_revisions` table holds build version history.
- **To test on the first deploy**: the Cache API on workers.dev.
- **Avatar menu button**: accessible name "Account menu" while the visible text is the initials; Lighthouse flags this in a non-scoring audit.
- Copy written without a spec source, pending review: the Terms 5-line summary and consent notice text (onboarding step 1, needs legal review), bell texts, the push explainer and iPhone steps, sign-in and link error messages, editor and empty-state lines ("Nothing here yet.", "Couldn’t load the feed"), landing section headings ("Your portfolio", "Our promises"), delete-dialog lines and the Telegram/Discord confirmations.
- The Grievance Officer's name, email and postal address are needed for `/legal/grievance` (the page says they are published before launch).
- The mockup's "4.2 / 5" build rating differs from the spec's score formula; the build page shows the spec's score.
- `JOBS_HMAC_KEY` must hold the same value in the Worker secrets and the GitHub Actions secrets; the session could not set the GitHub secret.
- Still open from kickoff: domain/TLD (settled: cleed.fyi); the teen consent verification method (Rule 10).
