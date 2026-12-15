<p align="center">
  <img src=".github/logo.png" alt="cleed." width="320">
</p>

<p align="center">
  A home for builders: portfolios, builds with real feedback, devlogs, discussions and communities.
</p>

<p align="center">
  <a href="https://github.com/qxmcu/cleed/actions/workflows/ci.yml"><img src="https://github.com/qxmcu/cleed/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="License: AGPL-3.0"></a>
  <a href="https://cleed.fyi"><img src="https://img.shields.io/badge/live-cleed.fyi-c1663f" alt="Live at cleed.fyi"></a>
  <img src="https://img.shields.io/badge/runs%20on-Cloudflare%20Workers-f38020" alt="Runs on Cloudflare Workers">
</p>

---

Cleed is where people show what they're building and get honest feedback on it. Post a build, keep a devlog, join a community, and keep a profile that reads like a portfolio instead of a CV.

Live at **[cleed.fyi](https://cleed.fyi)**.

## Stack

SvelteKit and Hono on Cloudflare Workers, D1 (SQLite) for data, Backblaze B2 for images, Durable Objects for live chat, Cron Triggers for scheduled jobs. Everything is designed to run on Cloudflare's free plan.

## Running it locally

Needs Node 22+ and pnpm.

```sh
pnpm install
cp .dev.vars.example .dev.vars   # fill in what you need
pnpm db:migrate:local
pnpm db:seed:local               # optional sample data
pnpm dev
```

Tests:

```sh
pnpm check && pnpm lint
pnpm test        # unit and API (Vitest)
pnpm test:e2e    # flows at 360, 768 and 1440 px (Playwright)
```

## Repo map

| Path              | What's there                                       |
| ----------------- | -------------------------------------------------- |
| `src/routes`      | Pages                                              |
| `src/lib/server`  | API, auth, moderation, jobs                        |
| `workers/`        | Chat relay (`cleed-dm`) and scheduled jobs (`cleed-cron`) |
| `migrations/`     | D1 schema, numbered                                |
| `legal/`          | Terms, Privacy Notice and other policies           |
| `docs/`           | Spec, blueprint and progress notes                 |

## Contributing

Issues and pull requests are welcome. Security reports go through [GitHub security advisories](https://github.com/qxmcu/cleed/security/advisories/new), not public issues.

## License

[AGPL-3.0](LICENSE). The "cleed." name and logo aren't covered by the license.
