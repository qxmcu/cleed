# Cleed — rules for Claude Code

Cleed (cleed.) is an open-source website for builders: portfolios with LinkedIn-style career profiles, builds with structured feedback, devlogs, discussions, communities, a news page, and glass-box AI moderation. Built by one student developer (John) who reviews every change. Audience: student and indie builders worldwide, ages 14+. Cleed is global: never label it as Indian or India-only in site copy (legal pages still name Indian law, which governs the operator).

## Source of truth
- docs/build-spec.md decides WHAT to build: routes, screens and all their states, components, flows, permissions, data model, API, notifications, legal consent checkpoints, edge cases, QA.
- docs/blueprint.md explains WHY: stack, free-tier limits, moderation, legal, growth.
- design/stitch/ (design.md, HTML, screenshots) shows how things LOOK. Visual reference only.
- If the spec and a mockup disagree, follow the spec and tell me. If the spec is silent, STOP and ask; propose the exact addition. Never invent features, screens, options or copy.
- docs/progress.md: update it at the end of every task (done, in progress, open questions).

## Stack (don't change without asking)
- SvelteKit (SSR) + Hono API, TypeScript strict, on Cloudflare Workers (adapter-cloudflare).
- D1 (SQLite + FTS5) with numbered SQL migrations in /migrations. Images in a private Backblaze B2 bucket (S3-compatible API, behind the storage interface in src/lib/server/media/store.ts so R2 can replace it later), served by the main Worker at https://cleed.fyi/media/<key> (image types only, nosniff, inline, strict CSP, never Set-Cookie, cookie-free cache key; chat photos use signed, expiring links after a conversation check). KV only for the ban list. Workers Cache API for feeds and images. Workers Rate Limiting binding.
- Workers AI: Llama Guard 3 8B + a small Llama rubric model; Groq as optional fallback.
- Hosting: Worker named `cleed`, served at https://cleed.fyi (custom domain). The old https://cleed.qxmcu.workers.dev address 301-redirects to it in Worker code, except /api/health. OAuth providers: GitHub, Google, Discord, GitLab (no Microsoft); callbacks at /auth/<provider>/callback.
- GitHub Actions (public repo) for news ingest, AI news briefs, digests, sitemap, data exports.
- Turnstile. /admin and /api/admin/* need the admin role (checked on the server) and an OAuth sign-in within the last 24 hours; every admin session start alerts the founder by Telegram and push. No Cloudflare Zero Trust (it needs a card).
- Notifications: in-site bell, Web Push (VAPID, minimal service worker with NO offline caching), Telegram bot, Discord webhook. Email ONLY for account/security/legal messages, all through one sendEmail(). It sends through Resend from noreply@cleed.fyi and falls back to the dev outbox (email_outbox table + Worker log) if the key is missing or Resend fails.
- Tests: Vitest (unit + API) and Playwright (flows, 360/768/1440 px). Package manager: pnpm.

## Hard limits (Cloudflare free plan)
- 10 ms CPU per request: handlers only wait on I/O; no heavy parsing, image work or crypto loops in requests. Heavy work goes to GitHub Actions or the browser.
- D1 counts rows READ: every query uses an index; keyset pagination (never OFFSET), 25 items per page; log rows_read in dev and flag anything over 1,000 per request.
- Never write to KV from user actions. Use D1 for counters, Cache API for caching.
- Max 50 subrequests per request; keep handlers to a few queries.

## Security (non-negotiable)
- OAuth with state + PKCE; accounts keyed to (provider, provider_user_id), never email or username; never auto-merge accounts by email.
- Sessions in HttpOnly; Secure; SameSite=Lax cookies; CSRF token on every write.
- Markdown rendered with raw HTML off and sanitised; CSP with SvelteKit nonces (kit.csp), no unsafe-inline.
- Uploads only through /api/upload: auth, ≤ 200 KB, magic-byte check, WebP/PNG/JPEG only, nosniff, served from /media/ on the main site with no cookies set.
- Link unfurling: https:443 only, block private/loopback IPs, 3 s timeout, 100 KB cap, max 2 redirects re-checked.
- /api/ingest: HMAC signature + 5-minute timestamp window.
- Every permission enforced on the SERVER per the permissions matrix; the UI only hides what the server refuses.
- AI prompts treat user text as data inside delimiters; validate model JSON with a schema; invalid output = "needs human review". AI never bans, mutes or shadow-limits.
- No secrets in code or commits. .dev.vars is git-ignored.

## Design
- Look: a quiet, plain web tool. Hairline borders, 2–3 px radii, no shadows, gradients or grain. Use ONLY the design tokens (CSS variables) from the spec. No raw hex in components, no #FFFFFF or #000000. No inline style= attributes.
- One dark theme (no theme switcher). Palette, type scale and radii are in docs/build-spec.md › Design tokens and components; all values live in src/lib/styles/tokens.css. Stylelint enforces: raw hex only in tokens.css, no box-shadow, no gradients, color/fill never --canvas or --well.
- Interaction style: one primary button per screen (light fill, dark text); secondary buttons are transparent with a 1 px border; chips, tabs and inputs have hairline borders; lists are hairline rows, not filled cards. Terracotta is for small signals only (unread marks, current-item bars, focus ring), never large fills. Hover/pressed/selected per the spec tokens. Keyboard focus ring via :focus-visible only.
- Fonts: Geist Sans, self-hosted (headings; h1 at most 28 px), Inter (UI/body, 15 px). Monospace (--font-code, system monospace) only for real code. Lucide icons, 1.5 px stroke.
- Mobile first: 360 px, then 768 px, then 1200 px+. No horizontal overflow except intentional carousels. Tap targets ≥ 44 px.
- Every screen implements all 6 states: loading, empty, partial, error, no permission, signed out.

## Legal and privacy
- Every consent checkbox exactly as in the spec's Legal section: unticked by default, plain notice beside it, recorded in the consents table with version. Optional consents never bundled with required ones; withdrawing is as easy as giving.
- Under-18 accounts: parental consent flow, no behavioural personalisation, Mature hidden, swear masking forced on, profile noindex.
- AI-generated images get a visible "AI-generated" label when the uploader marks them.
- Never add analytics trackers, ads, or third-party scripts. The one exception is Turnstile (challenges.cloudflare.com), allowed in the CSP for that alone.

## Accessibility
- Keyboard usable, visible focus, labels on every control, alt text required on uploads, AA contrast, prefers-reduced-motion respected.

## How to work
1. Before coding any task, write a short plan: files to create/change, migrations, tests. Wait for my OK on anything structural.
2. Work on one screen or flow at a time, in the order of the phase prompt.
3. Write tests first for anything with rules (auth, permissions, formulas, limits, consent, moderation).
4. After each task: run lint, typecheck and tests; fix failures; then show me files changed, how to test it manually, and the spec's Definition of Done checklist with each item ticked or explained.
5. Small commits with clear messages (feat:, fix:, test:, chore:). Never force-push.
6. If you're unsure, ask. If something in the spec looks wrong or unsafe, say so before building it.
7. PR descriptions, commit messages and docs are written for people reading the repo, not for me. Say what changed, why, and how to test it, in neutral third person. No questions, no "you", no chat-style updates, no "I did X". Questions and decisions for me go only in the chat.

## Git Commits
Before making any git commits in a cloud environment, always configure git user identity to match my GitHub profile:
- `git config user.name "qxmcu"`
- `git config user.email "johnscomputer104@gmail.com"`

## Don't
- Don't change the stack, add paid services, or add dependencies over 50 KB without asking.
- Don't scrape LinkedIn or any site; LinkedIn import reads the member's own data file in the browser only.
- Don't write placeholder TODOs in place of required states or checks.
- Don't claim something works without running it.
