# Agent rules

Read and follow CLAUDE.md. It is the single source of truth for this repo (stack, limits, security, design, legal, commit rules). The docs it points to (docs/build-spec.md, docs/blueprint.md, design/stitch/NOTES.md) apply too.

Extra rules for Codex:

- Small, focused fixes only. One PR per fix. Never push to main or merge your own PR.
- Don't change migrations, auth or consent code without asking first. Permissions and moderation code may be changed when the task is Phase 4.
- Run `pnpm check`, `pnpm lint` and `pnpm test` before opening a PR.
