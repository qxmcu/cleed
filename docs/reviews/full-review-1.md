# Full review 1 (13 Dec 2026)

Security audit, free-tier check and spec check (prompts in `docs/ai-agent-prompts.md`) across the repo, with extra attention on direct messages, group chats, Trusted colleague, private community invites, appeal sessions, upload and GIF paths, email sending and D1 writes per day.

Scope note: this was a code read plus targeted tests, not a line-by-line audit of every file. Live measurements of rows read and CPU per route still need `wrangler tail` or the Cloudflare dashboard (no API token in the build environment).

## Fixed in this pass

| Severity | Where | Problem | Fix |
| --- | --- | --- | --- |
| High | `src/lib/server/content/career.ts` (`startVerification`) | With Resend live, any member could send unlimited work-email codes to any address: mail abuse, and it could use up the Resend daily quota that parent-consent and security emails depend on. | 3 codes per member per UTC day (`code_limit`, 429), counted in `counters` and cleared by daily-reset. Test in `tests/api/career.test.ts`. |
| High (free tier) | `src/lib/server/dm/service.ts` (`appendStatements`) | Every group message rewrote every member's `dm_members` row (and two indexes). One busy 250-person group could use most of the 100,000 D1 writes a day. | In groups, a member who already has unread messages is touched again only after 30 minutes (`GROUP_FANOUT_MS`). Unread then reads "at least 1" and the inbox order lags by up to 30 minutes; reading the chat recounts exactly. Worst case for a 250-person group that never reads: about 12,000 writes a day instead of about 750 per message. Test in `tests/api/groups.test.ts`. |
| Medium (free tier) | `src/lib/server/content/hot-scores.ts` | Top scores for every post from the last 30 days changed every hour, so each recent post was rewritten 24 times a day. | Posts newer than 3 days are rescored hourly; older ones on the midnight UTC run only. Test in `tests/api/job-runs.test.ts`. |
| Medium | `src/lib/server/email.ts` | Header injection through the recipient or subject. | Fixed in Part A: one plain address only, subject flattened to one line. Tests in `tests/unit/email.test.ts`. |
| Medium | `src/lib/server/dm/service.ts` (archived messages) | GIPHY GIFs in 90-day-old (packed) chats lost their image. | Fixed in Part C. |

## Checked, no change needed

- **SQL injection:** every string-built query interpolates only constants or placeholder lists (`social.ts`, `reports.ts`, `admin.ts` grievance column, `dm.ts` report ids).
- **Uploads and GIFs:** `/api/upload` checks sign-in, upload rate limit, declared and real size (200 KB), magic bytes (GIF only with `?kind=gif`), and stores by content hash. Comments, Discover logos and posts accept only the member's own `scope = 'public'` media; chats accept only the sender's own uploads, the Cleed GIF set or a verified GIPHY id (G only in teen or mixed chats). GIPHY search runs on the server with the key, never in the browser.
- **Group chats:** membership is loaded for every action; only owners and mods add, remove or rename; only owners change roles; community groups need the community's owner or mods to create; ages never mix; teens can only be added by someone they follow back; blocks stop adds both ways.
- **Private community invites:** tokens are 20–64 URL-safe characters, stored as a keyed hash, expire, have a use cap and can be revoked; banned members can't join through them; switching to private is owner-only and drops posts from the main feeds.
- **Appeal sessions:** a separate `__Host-` cookie, keyed-hash token, expiry, tied to one ban case, and `appealRouteAllowed` limits the session to that case's page and API.
- **Trusted colleague:** only teens create invites (single use, 24 hours); adult pairs need the parent's approval by an emailed single-use link; parent re-sends are limited to one a day.
- **Jobs:** `/api/jobs/*` and `cleed-cron` use the same HMAC signature with a 5-minute window; a bad signature is refused and not logged as a run.

## Open (not fixed here)

| Severity | Where | Problem | Suggested fix |
| --- | --- | --- | --- |
| Medium | `private-communities.ts` (`acceptInvite`) | Two people accepting the last use of an invite at the same moment can both join (the member insert isn't tied to the use count). | Insert the member only when the use update changed a row (`INSERT ... SELECT ... WHERE changes() = 1` order swap). |
| Medium | `private-communities.ts`, communities | `member_count` is recounted with `count(*)` on each join, which reads every member row of large communities. | Increment by `changes()` instead of recounting. |
| Medium | `dm/storage.ts` (`compactDms`) | Packing deletes 100 message rows per run when there is a backlog (about 40,000 row writes a day at most). Steady state is small. | Watch the D1 writes card once chats pass 90 days; lower the block rate if needed. |
| Medium | Teen sign-up | Parental verification (Rule 10) is still the stub in `ParentVerifier`; teen sign-up is now on in production. | Choose a verification provider before the DPDP rule applies on 14 May 2027. |
| Low | Email | `resendStatus` can't read delivery status with a send-only Resend key. | Use a full-access key only in a job if delivery checks are wanted, or check the Resend dashboard. |
| Low | Time zones | Quiet hours, Ship Friday weeks and short dates use India time for everyone. | Per-member time zone setting. |

## Free-tier estimate (300 active members, 40 pages and 5 writes each a day)

| Resource | Estimate per day | Free limit | Share |
| --- | --- | --- | --- |
| Worker requests | about 13,000 pages + API calls + about 400 cron calls | 100,000 | ~15% |
| D1 rows written | about 1,500 member writes × ~4 rows + about 3,000 from jobs (job log, hot scores, notifications) | 100,000 | ~10% (busy group chats add up to 12,000 each) |
| D1 rows read | feeds are cached; post pages read under 200 rows | 5,000,000 | well under 20% |
| KV writes | admin bans only | 1,000 | ~0% |
| Emails (Resend) | security and consent emails, capped work-email codes | 100 | low; watch once teen sign-up grows |

## Spec check (summary)

- Parts A–C match the launch prompt. Teen sign-up is on per john's instruction; the spec line that kept it off until email worked is updated.
- Features built without a spec source, recorded in `docs/progress.md` and `docs/last-minute-add-ons.md`: the add-ons (GIFs, group chats, Discover, AI slop labels, reposts, private communities), the job run log and the tap-to-show GIF setting.
- Phase 8 items (SEO files, axe pass, performance budget, Promises/About/Status/Changelog pages) are Part E.
