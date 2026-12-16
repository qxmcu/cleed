---
title: Cookies
version: 1.1
effective: 2026-12-16
summary: Essential cookies only. No trackers.
---

Cleed uses only the cookies it needs to work. There are no advertising, analytics or tracking cookies, so there's no cookie banner.

| Cookie           | What it does                                                          | How long                         |
| ---------------- | --------------------------------------------------------------------- | -------------------------------- |
| Session          | Keeps you signed in                                                   | Until you sign out or it expires |
| CSRF token       | Protects forms from cross-site attacks                                | Your session                     |
| Device           | Recognises a device you've used before, for new-device sign-in alerts | 400 days                         |
| Sign-in state    | Protects the sign-in step (state and PKCE)                            | 10 minutes                       |
| Pending sign-up  | Holds your verified sign-in during setup                              | 30 minutes                       |
| Repo import      | Lets you pick repos to import, without storing your access token      | 30 minutes                       |
| Appeal           | Lets a suspended or banned account file an appeal                     | 30 minutes                       |
| Side navigation  | Remembers whether the side navigation is collapsed on this device     | 1 year                           |
| Your communities | Remembers whether the Your communities list is open on this device    | 1 year                           |

Cloudflare Turnstile, used once on a new account's first post, may set its own cookie to tell people and bots apart.

## Changelog

- **1.1 (16 Dec 2026):** Removed the theme cookie (Cleed has one theme). Listed the device, appeal and navigation cookies.
- **1.0 (13 Dec 2026):** First version.
