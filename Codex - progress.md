# Codex progress — Phase 4

Work stopped on December 13, 2026, before a pull request was opened. The implementation is on [`codex/phase-4-moderation`](https://github.com/qxmcu/cleed/tree/codex/phase-4-moderation) at `621cc8f`. The progress file is the only Phase 4 deliverable on `main`.

## What the repository already had

- Phase 2 already enforced write limits, duplicate-post checks, first-post human review, and swear masking. It also had a Llama Guard integration that stored safety labels. This branch builds on those paths.
- The initial schema already had reports, AI labels, an append-only moderation log, appeals, strikes, and ban fingerprints. Additional storage was needed for the retry queue, versioned controls, case evidence and confirmation, and appeal-only sessions.
- The approved policy superseded two points in the original prompt. Credible threats require human review before a ban. Track B strikes expire after 90 days without a new strike.

## What is on the implementation branch

- A `ModerationProvider` interface with production Workers AI adapters for Llama Guard 3 8B and the Cleed rubric, deterministic local fixtures, schema validation, an estimated daily Neuron budget, and scheduled rechecks. Groq rubric fallback is off by default. The branch also adds a hostname blocklist and optional Google Safe Browsing.
- Private labels for authors and authorized moderators, an author-controlled flair suggestion, the comment tone nudge, and the editor’s Mature suggestion. Spam can go to the held queue. Automated instant hiding is limited to malware, CSAM, and doxxing. Human moderators handle account sanctions.
- Server-side admin checks on pages and APIs, the moderation console and queue, scoped community actions, and the public modlog with usernames, content, evidence, and private notes omitted.
- Track A immediate human removal and ban, with a 24-hour confirmation window and automatic lifting of an unconfirmed ban. Track B advances through warning, a 24-hour mute, a seven-day suspension, and a ban. The branch includes independent appeal review, strike removal and content restoration on a successful Track B appeal, session revocation, and HMAC fingerprints of linked provider IDs.
- Banned members can verify an already-linked provider for a 30-minute appeal-only session scoped to one decision. That credential can read the reason and evidence summary, submit one appeal, and see its status.
- The Blueprint and Build Spec include the approved enforcement tracks and member-facing wording.

## Migration on the branch

`0005_moderation.sql` is additive. The upgrade test applies migrations 0001–0004, loads the existing seed, then applies 0005 and checks the seeded posts and foreign keys.

| Table | Added columns |
| --- | --- |
| `posts` | `moderation_version`, `community_pinned`, `community_hidden` |
| `comments` | `moderation_version` |
| `ai_labels` | `content_version`, `suggested_flair`, `disposition` |
| `reports` | `community_id`, `escalated_at` |
| New `moderation_backlog` | `target`, `retry_at` |
| New `moderation_controls` | `key`, `value` |
| New `moderation_rubrics` | `id`, `prompt`, `created_at` |
| New `moderation_cases` | `id`, `user_id`, `evidence_summary`, `previous_content_status`, `previous_held_reason`, `confirm_by`, `confirmed_at`, `lifted_at` |
| New `appeal_sessions` | `id`, `case_id`, `expires_at` |
| New `moderation_case_fingerprints` | `case_id`, `hmac` |

## Verification at the stopping point

- `pnpm check` and `pnpm lint` passed on `621cc8f`.
- The full `pnpm test` run passed 295 tests before the final RSS and browser-test adjustments. The focused rerun against the branch head was interrupted.
- Flow 8 passed in Playwright at 360 px and 768 px on the branch head. The final Playwright run was interrupted during the 1440 px project, so the full browser result remains unverified.
- A browser run caught an admin item error caused by a consent timestamp query using the wrong column name. The query now reads `created_at`. The final browser run reached the report, removal, appeal, independent review, and restoration sequence successfully at both completed widths.

## Production checks and dashboard setup still open

- Apply the D1 migration before serving the implementation. Verify the production D1, `BANS`, and `AI` bindings. Configure Cloudflare Access for `/admin` and `/admin/*`. The server enforces the admin role independently.
- Configure `SAFE_BROWSING_KEY`, `MODERATION_DISCORD_WEBHOOK`, and the usage alert. Match the Worker and scheduled-job `JOBS_HMAC_KEY` values. For the live admin usage cards, configure `CF_ANALYTICS_TOKEN` with Account Analytics Read access, `CF_ACCOUNT_ID`, and `CF_D1_DATABASE_ID`. Keep Groq disabled unless approved.
- Verify both Workers AI response formats with benign fixtures, compare estimated Neurons with actual usage, and confirm quota reset and backlog recovery. Check a confirmed malware match, cached-feed removal, Discord delivery, and actual Worker and D1 usage.
- Verify the Mature filter and private labels with production test accounts. Check the Access policy, mobile Emergency hide, the 24-hour Track A deadline, and the restricted OAuth session with linked providers.
- Production appeal email, uploads, and the separate CSAM image scanner still require the planned mail and media setup. The repository uses the dev email outbox and has uploads disabled.
