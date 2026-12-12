# Cleed progress

Updated by the AI coding agent at the end of every task.

## Done
- Repo created; docs uploaded.
- Kickoff (12 Dec 2026):
  - Full-page PNGs of all 143 Stitch screens in `design/stitch/screenshots/` (390 / 768 / 1440 px by filename).
  - Plan changes applied to `docs/blueprint.md`, `docs/build-spec.md` and `design/stitch/NOTES.md`:
    - Microsoft sign-in dropped. Providers: GitHub, Google, Discord, GitLab.
    - No email provider yet: account/security/legal emails go to a dev outbox (`email_outbox` table + Worker log). Resend (Brevo fallback) after the domain is bought.
    - Worker is named `cleed`, served at `https://cleed.qxmcu.workers.dev`; OAuth callbacks at `/auth/<provider>/callback` (auth routes sit at the site root, not under `/api`).
  - Cloudflare access checked: `wrangler whoami` works (account `6589515d021b1082a7305ec9f7ff963b`, workers.dev subdomain `qxmcu`). No Workers or D1 databases exist yet.

## In progress
- Kickoff review: waiting for John's answers on the gaps list and OK on the Phase 1 plan.

## Open questions
- Official launch communities (5–6): TBD by John
- Domain / TLD: TBD (blocks Resend and a proper cookie-less media subdomain; Cache API and a path-only Access rule on workers.dev to be tested on first deploy)
- Teen consent verification method (Rule 10): TBD
- Kickoff gaps list (see the kickoff reply), pending answers
- `CLAUDE.md` and the Phase 2 prompt in `docs/ai-agent-prompts.md` still mention Microsoft / Resend-now; not edited without OK
