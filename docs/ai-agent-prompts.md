# Claude Code prompts

Everything to paste into Claude Code to build Cleed from the Blueprint, Build spec and your Stitch designs.

## Setup

Claude Code reads a `CLAUDE.md` file in your repo on every session, so the permanent rules live there. Each phase then gets its own short prompt, so the context stays focused.

**1. Make the repo**

```text
cleed/
  CLAUDE.md                 ← paste from the next section
  docs/
    blueprint.md            ← this doc's Blueprint tab, exported as Markdown
    build-spec.md           ← the Build spec tab, exported as Markdown
    progress.md             ← empty; Claude Code keeps it updated
  design/
    stitch/
      design.md             ← exported from Stitch
      *.html                ← one file per screen, named by route (home-feed.html, post-page.html…)
      screenshots/          ← PNGs of each screen (Claude Code can look at images)
```

**2. Export the doc.** Use the doc's export to Markdown, then split the Blueprint and Build spec tabs into the two files above.

**3. How to run each phase**

1. Start a fresh session (or `/clear`) at the start of each phase.
2. Switch to **plan mode** first, then paste the phase prompt. Read the plan, correct it, then let it build.
3. Commit after every working step (Claude Code can do it; ask for small commits).
4. At the end of each phase, run the **spec check** and **security audit** prompts from the last section.
5. Test it yourself on your phone and laptop before moving on.

**Keep secrets out of chats:** put keys in `.dev.vars` (local) and Worker secrets (production). Never paste real keys into a prompt.

## CLAUDE.md

Save this as `CLAUDE.md` in the repo root. It applies to every session.

```markdown
# Cleed — rules for Claude Code

Cleed (cleed.) is an open-source website for builders: portfolios with LinkedIn-style career profiles, builds with structured feedback, devlogs, discussions, communities, a news page, and glass-box AI moderation. Built by one student developer (John) who reviews every change. Audience: Indian student and indie builders, ages 14+.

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
- Use ONLY the design tokens (CSS variables) from the spec. No raw hex in components, no box-shadow, no gradients, no #FFFFFF or #000000. Add Stylelint rules enforcing this.
- Two themes: Dark (default) and Paper, plus System. Every screen works in both.
- Interaction style: tonal fills, NO borders or coloured outlines on buttons, chips, tabs, inputs, toggles. Hover/pressed/selected per the spec tokens. One solid terracotta primary per screen. Keyboard focus ring via :focus-visible only.
- Fonts: Fraunces (headings), Inter (UI/body), JetBrains Mono (code). Lucide icons, 1.5 px stroke.
- Mobile first: 360 px, then 768 px, then 1200 px+. No horizontal overflow except intentional carousels. Tap targets ≥ 44 px.
- Every screen implements all 6 states: loading, empty, partial, error, no permission, signed out.

## Legal and privacy
- Every consent checkbox exactly as in the spec's Legal section: unticked by default, plain notice beside it, recorded in the consents table with version. Optional consents never bundled with required ones; withdrawing is as easy as giving.
- Under-18 accounts: parental consent flow, no behavioural personalisation, Mature hidden, swear masking forced on, profile noindex.
- AI-generated images get a visible "AI-generated" label when the uploader marks them.
- Never add analytics trackers, ads, or third-party scripts. The one exception is Turnstile (challenges.cloudflare.com), allowed in the CSP for that alone.

## Accessibility
- Keyboard usable, visible focus, labels on every control, alt text required on uploads, AA contrast in both themes, prefers-reduced-motion respected.

## How to work
1. Before coding any task, write a short plan: files to create/change, migrations, tests. Wait for my OK on anything structural.
2. Work on one screen or flow at a time, in the order of the phase prompt.
3. Write tests first for anything with rules (auth, permissions, formulas, limits, consent, moderation).
4. After each task: run lint, typecheck and tests; fix failures; then show me files changed, how to test it manually, and the spec's Definition of Done checklist with each item ticked or explained.
5. Small commits with clear messages (feat:, fix:, test:, chore:). Never force-push.
6. If you're unsure, ask. If something in the spec looks wrong or unsafe, say so before building it.

## Git Commits
Before making any git commits in a cloud environment, always configure git user identity to match my GitHub profile:
- `git config user.name "qxmcu"`
- `git config user.email "johnscomputer104@gmail.com"`

## Don't
- Don't change the stack, add paid services, or add dependencies over 50 KB without asking.
- Don't scrape LinkedIn or any site; LinkedIn import reads the member's own data file in the browser only.
- Don't write placeholder TODOs in place of required states or checks.
- Don't claim something works without running it.
```

## Kickoff prompt

Paste this in plan mode for your very first session.

```text
First, if design/stitch/screenshots/ doesn't exist yet: install Playwright with Chromium and save a full-page PNG of every file in design/stitch/screens/ to design/stitch/screenshots/ with the same name. Viewport from the filename: mobile → 390 px, tablet → 768 px, desktop or anything else → 1440 px. Use a temporary script (delete it after), don't add Playwright to the app's dependencies yet, and commit with "chore: add Stitch screenshots".

Then read CLAUDE.md, docs/blueprint.md, docs/build-spec.md and everything in design/stitch/ (NOTES.md and INDEX.md first; look at the screenshots for at least the home feed, post page, profile, editor and onboarding step 1, in both themes). Do NOT write app code yet.

Give me:
1. A one-paragraph summary of what Cleed is, in your own words, so I know you understood it.
2. The repo structure you'll create (folders for routes, API, components, lib, migrations, tests, workers, GitHub Actions), with one line on what goes where.
3. The full list of D1 tables you'll create in the first migration, matching the spec's Data model, including the career, consents and notification tables.
4. Every gap, contradiction or unclear point you found between the blueprint, the spec and the Stitch designs, as a numbered list with your suggested fix for each.
5. Anything in the plan you think will break the Cloudflare free-tier limits, and how you'd avoid it.
6. Your plan for Phase 1 (Setup + design system) as numbered steps, each small enough for one commit.

Wait for my answers to point 4 and my OK on point 6 before starting.
```

## Phase prompts 1–4

Start each in a fresh session, in plan mode.

**Phase 1 — Setup and design system**

```text
Phase 1: Setup + design system. Follow CLAUDE.md. Spec sections: Read this first, Sitemap, Layout and navigation, Design tokens and components, System pages, Microcopy and illustrations.

Build, in this order, one commit each:
1. SvelteKit + Hono project on Cloudflare Workers with wrangler config (D1, R2, KV, Rate Limiting, Workers AI bindings), TypeScript strict, pnpm, ESLint, Prettier, Stylelint (ban box-shadow, gradients, raw hex outside tokens, #fff, #ffffff, #000), Vitest, Playwright.
2. Migration 0001 with the FULL data model from the spec, all listed indexes, and the FTS5 table. A seed script with realistic demo data (Indian student builders, builds, discussions, devlogs, career entries).
3. Security headers and CSP with SvelteKit nonces; CSRF helper; rate-limit helper; error handler returning {error:{code,message}}.
4. Design tokens as CSS variables for Dark and Paper themes, including the tonal interaction tokens; theme switch (Dark / Paper / System) saved per device and per account; fonts (Fraunces, Inter, JetBrains Mono, subset, font-display swap); the grain overlay.
5. Every base component from the spec's component table, with every listed state, and a /dev/components page showing them all in both themes (dev only).
6. The app shell: top bar, left nav, right rail, mobile bottom bar, footer, global banners, matching design/stitch at 360, 768 and 1440 px.
7. All system pages (404, 403, 401, 429, 500, daily limit, viral mode, maintenance, read-only, suspended, offline bar) with their illustrations as SVG placeholders named per the illustration list.
8. GitHub Actions CI: lint, typecheck, tests, Playwright at 3 widths; deploy to Cloudflare on main.

Done when: the shell and components match the Stitch screenshots, Lighthouse accessibility ≥ 95 on /dev/components, no Stylelint errors, CI green, and a preview URL works on my phone.
```

**Phase 2 — Core, sign-ins and notifications**

```text
Phase 2: Core loop, sign-ins and notifications. Follow CLAUDE.md. Spec sections: Screens › landing, sign-in, onboarding (adult path only for now); feeds, post page, editor; Notifications; Key user flows 1, 3, 5, 10; Permissions; API (Auth, Onboarding, Me, Posts, Comments, Social, Media, Notifications).

Build in this order:
1. OAuth for GitHub, Google, Discord, GitLab (state + PKCE; callbacks at /auth/<provider>/callback; nothing stored until onboarding step 1 passes), account linking, sessions, sign-out everywhere. Tests: callback tampering, linking an ID owned by another account, unverified emails.
2. Member and Builder tiers with the GitHub/GitLab automatic Builder check.
3. Onboarding steps 1–5 for adults, including the consent checkboxes from the Legal section (stored in consents with versions), interests, swear-masking choice, GitHub repo import as builds.
4. Editor for Post, Discussion, Devlog, Build with autosave, image upload pipeline (browser WebP compression, /api/upload rules, alt text required, AI-generated toggle), self-promo cooldown, duplicate check, first-24-hours link block.
5. Feeds: For you, Following, Latest, Top, Discussions, with flair filters, keyset pagination, Cache API, the "new posts" pill.
6. Post page and discussion page with nested comments, votes (vote weight formula, upvote-only on builds, the 3-per-author weekly downvote limit enforced server-side), bookmarks, share, report dialog, swear masking stored at write time.
7. Notifications: in-site bell + page, Web Push (VAPID, minimal sw.js, bundling, quiet hours, 404/410 cleanup), Telegram bot connect + sending, Discord webhook, and security emails (new device, provider linked) through sendEmail() into the dev outbox (Resend comes after the domain is bought).
8. Landing page and sign-in page.

Done when: flows 1, 3, 5 and 10 pass in Playwright at 3 widths, all permission tests pass, and rows_read per feed page is under 100.
```

**Phase 3 — Portfolios, feedback, career and skills**

```text
Phase 3: Portfolios, feedback, career profile and skills. Follow CLAUDE.md. Spec sections: Screens › build page, feedback, portfolio profile, project hub, Career profile; Key user flows 6 and 7; build score formula; Marks and Craft rank.

Build in this order:
1. Build page with the feedback panel, owner toolbar, collaborators (with confirm), project hubs.
2. Feedback: quick and full review forms, one per person per build, Helpful marking, author reply, private feedback option, the review-2-to-get-featured rule, build score with the Bayesian average (unit tests with edge cases).
3. Portfolio profile: header (with current job/school picks), featured builds (drag to reorder), tabs Builds · Posts · Career · Skills · Marks, side blocks, customise sheet, print-CSS PDF download, JSON-LD.
4. Career profile: all 8 sections with their fields, manual add/edit/delete/reorder, per-entry visibility, header picks, master and per-section toggles, linked builds, organisation suggestions, "Self-reported" note, work-email verification badge (code email, domain + hash only, 12-month expiry).
5. Optional LinkedIn import: parse the ZIP/CSVs entirely in the browser (Positions, Education, Certifications, Languages, Skills, Honors, Volunteering), review screen, save selected, re-import diffing. Unit tests with sample CSVs including broken rows.
6. Skills: max 5, optional level, "used in N builds" count, Skills tab and header chips; server rejects a 6th.
7. Marks and Craft rank calculation (from builds shipped and helpful reviews only), Ship Friday entry rules and weekly scoring job in GitHub Actions.

Done when: flows 6 and 7 pass, the career and LinkedIn-import tests pass, and a profile with every section filled matches the Stitch career screens at 3 widths in both themes.
```

**Phase 4 — AI moderation, filters and admin**

```text
Phase 4: AI moderation, filters, speech policy and admin. Follow CLAUDE.md. Spec sections: Blueprint › AI moderation, Speech policy, Age/content filters; Build spec › Screens › moderation, admin, community mod tools; Key user flow 8; Permissions.

Build in this order:
1. Rule layer: rate limits, duplicate check, link blocklist + Safe Browsing check.
2. AI check in ctx.waitUntil after save: Llama Guard 3 8B + the rubric model returning schema-validated JSON (spam, zero_effort, self_promo, personal_attack, wrong_flair, mature, confidence, reason). Prompt-injection tests (posts telling the model to mark them safe). Daily Neuron counter; backlog re-check when the budget resets.
3. Fixed action rules from the Blueprint table: labels visible only to the author and mods, flair suggestions, the tone nudge before posting (never blocks), held queue for spam, instant hide only for malware/CSAM/doxxing. Credible threats go to human review.
4. Speech policy: opinions never moderated; person-targeted attacks go to humans only; "Hide this user's comments on my posts", mute, block.
5. Mature labels (blur for adults, hidden for teens and signed-out visitors) and the AI suggestion when missing.
6. Admin console (8 pages) behind the role check and a fresh (24-hour) OAuth sign-in: dashboard with free-tier usage bars, queue + item view with the full action bar and required reasons, users, controls (viral mode, pause sign-ups, thresholds, rubric versions with rollback, word lists), Emergency hide that works on phones.
7. Track A confirmation within 24 hours, Track B strike ladder with expiry after 90 days without a new strike, cool-offs, bans (sessions deleted, KV ban flag, HMAC fingerprints), restricted 30-minute appeal sessions, appeals page and flow, public /modlog with usernames hidden and the monthly summary.

Done when: flow 8 passes end to end, every action writes to moderation_actions, AI never takes an action outside the rules table (tests prove it), and the admin dashboard numbers match real usage in a test run.
```

## Phase prompts 5–8

**Phase 5 — Legal pages and teen consent**

```text
Phase 5: Legal and teen consent. Follow CLAUDE.md. Spec sections: Legal (consent checkpoints, all 18 policy pages, takedown deadlines, emergency runbook); Screens › teen path and consent; Key user flow 2; Settings › Your data and Delete account; Key user flows 11 and 12.

Build in this order:
1. Versioned policy pages from /legal/*.md with effective dates, changelogs and "What changed" diffs. Write first drafts of all 18 pages from the spec's "Key contents" in plain English and mark each with a "DRAFT — needs legal review" banner that I remove after a lawyer checks it.
2. Every consent checkpoint (1–16) exactly as specified, the consents table records, Settings › Your data with per-consent Withdraw, and the blocking "Terms updated" dialog for material changes.
3. Teen path: age band from birth month/year, read-only "awaiting parent" state, parent email with a single-use 7-day token, parent page, the verification step behind a provider interface (stub it with a clear TODO for the chosen Rule 10 method and tell me what I need to sign up for), approve/decline/expire, teen restrictions everywhere.
4. Copyright notice form with all Rule 75 fields, grievance form, the admin grievances page with deadline timers (24 h, 7 days, 36 h, 3 h, 2 h), and Telegram + push escalation every 15 minutes until acknowledged.
5. Data export (built in GitHub Actions to R2, 7-day link) and account deletion with the 14-day grace period.
6. The 3-monthly rules reminder banner and the security.txt file.

Done when: flows 2, 11 and 12 pass, every consent has a test proving it starts unticked and is recorded with its version, and a teen account can't see Mature content or be personalised anywhere (tests).
```

**Phase 6 — News**

```text
Phase 6: News page. Follow CLAUDE.md. Spec sections: Blueprint › News page; Build spec › Screens › News; API › News.

Build in this order:
1. news_sources admin page with tiers and licence notes; seed the Tier A and Tier B sources from the Blueprint.
2. GitHub Actions workflow every 30 minutes: fetch the allowlisted feeds, parse, dedupe by canonical URL hash, tag topics, write AI briefs for Tier B from the feed text only (≤ 60 words), POST signed batches to /api/ingest, delete items older than 30 days without discussions. Add a weekly heartbeat commit so the schedule never gets disabled.
3. /news with For you (interest-based; adults may opt into learning from reads, synced once per session; never for teens), Latest and Most discussed, filter chips, "Why you see this" + "Less like this".
4. Tier A full-text reader with source and licence credit; Tier B brief page with "AI summary — can be wrong" and Read at source.
5. Discuss button creating a Discussion post with the news card attached; news pages listing their discussions; SEO for news-discussion pages.

Done when: the ingest job runs on a schedule in GitHub, no full text from Tier B sources is ever stored (test), and For you changes when interests change.
```

**Phase 7 — Official communities**

```text
Phase 7: Communities (official ones only at launch). Follow CLAUDE.md. Spec sections: Blueprint › Cleed Communities; Build spec › Screens › communities, community mod tools; Key user flow 9; Permissions.

Build in this order:
1. Communities directory, community page (Hot/New/Top, About, pinned posts, rules box before posting), join/leave/mute and notification levels.
2. Create community form and Moderator Agreement consent, behind a feature flag: admin-only now, opening to Builders with 100+ karma and 30+ days once I flip the flag.
3. Community mod tools (queue, rules, mods, bans, settings, modlog), mod actions limited to that community, Escalate to Cleed.
4. Community rules added to the AI rubric for that community's posts; labels shown to its mods.
5. Seed the 5–6 official communities from docs/progress.md (ask me for the list if it's not there).

Done when: flow 9 passes with the flag on, a community mod can't act outside their community (tests), and community posts can optionally appear in the main feed.
```

**Phase 8 — Launch hardening**

```text
Phase 8: Launch hardening before the private beta. Follow CLAUDE.md. Spec sections: Edge cases and QA checklist; Blueprint › Security checklist, Things people would hate, Pre-launch checklist.

Do all of this and report each item as done, failed (with the fix), or needs me:
1. Walk every edge case in the spec's checklist and add a test for each one that's testable.
2. Accessibility pass on every route in both themes at 3 widths (axe in Playwright); fix every issue.
3. Performance: JS budget under 150 KB on feed and post pages, LCP under 2.5 s on throttled 4G, no layout shift from images; report the numbers.
4. SEO: titles, descriptions, canonical URLs, OG images, sitemap.xml, robots.txt, JSON-LD, noindex where the spec says.
5. Free-tier audit: rows_read and CPU per route, KV writes, Neurons per post check; viral mode tested.
6. Security: run the security audit prompt, fix everything, and add Dependabot + secret scanning.
7. Promises, About (including "Built by one student with AI pair-programming, every change reviewed"), Status and Changelog pages.
8. Cloudflare Web Analytics and the D1 funnel counters (no trackers).
9. A beta checklist in docs/progress.md: what I need to set up (domain, OAuth apps, Telegram bot, Resend, VAPID keys, Zero Trust, CSAM scanning, billing alert), in order.

Done when: everything is green or listed as "needs me" with exact steps.
```

## Review and fix prompts

Run the first three at the end of every phase, each in a fresh session so Claude Code reviews with fresh eyes instead of defending its own work.

**Security audit**

```text
Act as a strict security reviewer who did not write this code. Audit the whole repo against CLAUDE.md's Security section and the Blueprint's Security checklist. Specifically check: OAuth state/PKCE and redirect handling; session and CSRF handling; every API route's server-side permission check against the spec's permissions matrix (list any route missing one); SQL injection (any string-built SQL); Markdown/XSS and CSP; upload validation; SSRF in the unfurler and verifiers; HMAC on /api/ingest; secrets in code, logs or git history; prompt injection in the AI moderation prompts; teen-data handling; rate limits on every write.

Report as a table: severity (critical/high/medium/low), file and line, the problem, a concrete exploit scenario, and the fix. Don't fix anything yet. Then wait for me to say which to fix.
```

**Spec check**

```text
Compare what's built against docs/build-spec.md for this phase's sections. For every screen, flow and endpoint in those sections, report: built and matches / built but differs (how) / missing. Check all 6 states on every screen, both themes, 360/768/1440 px, and the no-outline tonal interaction style against design/stitch. List anything you built that ISN'T in the spec. Finish with the Definition of Done checklist for each screen. Don't fix yet; give me the list.
```

**Free-tier check**

```text
Run the app locally with the seed data and measure, per route and per API endpoint: D1 rows read and written, CPU time, number of subrequests, KV reads and writes, and Workers AI Neurons per post check. Estimate the daily totals for 300 active members (each viewing 40 pages and making 5 writes a day) against the Cloudflare free limits in docs/blueprint.md. Flag anything over 20% of a daily limit, and anything that writes to KV from a user action. Propose fixes ranked by impact.
```

**Bug fix**

```text
Bug: [what happened, where, on which device/browser, steps to reproduce, what I expected].

First reproduce it with a failing test. Then find the root cause and explain it in 2–3 sentences before changing anything. Fix it with the smallest change that makes the test pass, run the full test suite, and tell me if the same mistake exists anywhere else in the code.
```

**Design fix**

```text
This screen doesn't match the design: [route] at [width] in [Dark/Paper] theme. Compare it with design/stitch/[file].html and screenshots/[file].png, list every difference (layout, spacing, type, colour tokens, interaction states, outlines), then fix them using only design tokens. Don't change behaviour.
```

**Resume after a break**

```text
Read CLAUDE.md and docs/progress.md. Tell me in 5 lines where we are, what's next, and any open questions. Then continue with the next task in plan mode.
```
