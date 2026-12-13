---
title: Cookies
version: 1.0
effective: 2026-12-13
summary: Essential cookies only. No trackers.
---

Cleed uses only the cookies it needs to work. There are no advertising, analytics or tracking cookies, so there's no cookie banner.

| Cookie          | What it does                                                     | How long                         |
| --------------- | ---------------------------------------------------------------- | -------------------------------- |
| Session         | Keeps you signed in                                              | Until you sign out or it expires |
| CSRF token      | Protects forms from cross-site attacks                           | Your session                     |
| Sign-in state   | Protects the sign-in step (state and PKCE)                       | 10 minutes                       |
| Pending sign-up | Holds your verified sign-in during setup                         | 30 minutes                       |
| Repo import     | Lets you pick repos to import, without storing your access token | 30 minutes                       |
| Theme           | Remembers Dark, Paper or System on this device                   | 1 year                           |

Cloudflare Turnstile, used once on a new account's first post, may set its own cookie to tell people and bots apart.

## Changelog

- **1.0 (13 Dec 2026):** First draft.
