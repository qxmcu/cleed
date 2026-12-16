---
title: Privacy Notice
version: 1.8
effective: 2026-12-16
summary: What Cleed collects, why, who processes it, how long it's kept, and your rights.
---

Cleed is at [cleed.fyi](https://cleed.fyi). It collects as little as it can. We never sell your data, never show ads, and never train AI on your content. This notice follows India's Digital Personal Data Protection Act, 2023 and the Digital Personal Data Protection Rules, 2025.

## What we collect and why

| Data                                                      | Why                                                       | Legal basis                                                                     |
| --------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Sign-in provider and provider user ID                     | To sign you in and keep your account separate from others | Consent (creating an account)                                                   |
| Email from your provider (encrypted)                      | Account, security and legal messages only                 | Consent                                                                         |
| Handle, display name, bio, city, links, avatar            | Your public profile                                       | Consent                                                                         |
| Month and year of birth, age band                         | To apply teen protections and parental consent            | Legal obligation                                                                |
| Posts, builds, comments, feedback, career entries, images | To show what you share                                    | Consent                                                                         |
| Votes, follows, bookmarks, blocks, mutes                  | To run the features you use                               | Consent                                                                         |
| Answers to builders' feedback forms                       | To pass your feedback to the builder who asked            | Consent (choosing to answer)                                                    |
| Interests and, if you allow it, what you read             | Personalised News (adults only, optional)                 | Consent you can withdraw                                                        |
| Session and device hashes, hashed IP and browser          | Security: sessions, new-device alerts, abuse limits       | Consent (creating an account); keeping security logs is also a legal obligation |
| Consent records                                           | To prove what you agreed to and when                      | Legal obligation                                                                |
| Telegram chat ID or Discord webhook, if you connect them  | To send notifications there                               | Consent you can withdraw                                                        |

We don't use analytics trackers or third-party scripts. The one exception is Cloudflare Turnstile, a human check on a new account's first post and on feedback forms answered while signed out.

## Who processes it

- **Cloudflare** hosts Cleed (Workers, D1 database) and runs Turnstile.
- **Backblaze** stores uploaded images in a private B2 bucket. Only Cleed's server can read it; images reach you through cleed.fyi.
- **Resend** sends account, security and legal emails from noreply@cleed.fyi. It receives your email address, the subject and the message, and nothing else about you.
- **Telegram** and **Discord**, only if you connect them.
- **GitHub, Google, Discord, GitLab** when you sign in with them.

## How long we keep it

See [Data Retention](/legal/retention). In short: your content stays until you delete it; deleted accounts are wiped after 14 days; security logs and removed-content records are kept for 180 days.

Deleted images are permanently removed from storage within 7 days.

## Your rights

You can:

- **see and download** your data (Settings › Your data › Export);
- **correct** it (Settings › Profile);
- **erase** it (delete posts or your whole account);
- **withdraw** any optional consent, as easily as you gave it (Settings › Your data);
- **nominate** someone to act for you if you die or can't act;
- **complain** to our Grievance Officer (see [Grievance Redressal](/legal/grievance)), and then to the Data Protection Board of India if you're not satisfied.

## If something goes wrong

If a breach affects your personal data, we'll tell you without delay: what happened, what it means for you and what you can do. We'll also report it to the Data Protection Board of India as the law requires.

## Direct messages

- **What we store:** the messages you send and receive, reactions, when messages were read (if read receipts are on for both of you), and who you message. Photos in messages, when photos are switched on, are stored like other images.
- **Encryption:** messages are encrypted at rest with a key only Cleed's servers hold. They are **not end-to-end encrypted**. Cleed could technically read them; we don't, except as described here.
- **Who can read them:** only the people in the conversation. Moderators can read messages only when someone reports them, and only the reported messages plus up to 10 before them, which are copied into the report. Every time a moderator opens them is written to the public modlog, without any message text. Automatic safety checks (Workers AI) read messages in conversations that include someone under 18, and the first message from a new account. They only flag messages for a human; they never ban or mute anyone.
- **Live delivery:** a small relay tells your browser when something changed in a conversation. It never sees message text.
- **Notifications:** push and Telegram alerts say who messaged you, never what they said.
- **Trusted colleagues:** for members under 18 we store who their Trusted colleagues are, and for adult Trusted colleagues the parent's approval (recorded as consent). The parent who gave consent can see the list (names only, never messages).
- **Retention:** a message is deleted 30 days after both people delete it (or the conversation), or close their accounts. Reported messages are kept with the report for as long as the law requires (see [Data Retention](/legal/retention)).
- **Photos and GIFs in messages:** a photo or GIF you upload in a chat is kept for 30 days, then the file is deleted and the chat shows "Photo expired" with its description. Chat uploads can't be reused on public pages. GIFs picked from the Cleed GIF set aren't deleted, because they are shared.
- **GIF search (GIPHY):** when you search for a GIF, Cleed's server sends only your search words to GIPHY, never your account or who you are. GIF images load from GIPHY's servers (media.giphy.com), so GIPHY sees the IP address of anyone who views them, like any website that serves an image. With **Show GIFs only after a tap** (Settings › Preferences; on by default for members under 18), no GIF image loads from GIPHY until you tap it. Members under 18, and chats that include someone under 18, get only GIFs rated G.
- **Older messages:** after 90 days, messages are packed into compressed blocks, still encrypted with the same key. They stay readable in the chat but can no longer be edited, reacted to or replied to.
- **Group chats:** a group stores its name, its members and their roles (owner, moderator, member), and, for a community group, the community it belongs to. Everyone in a group can read its messages from the time they joined. Groups never mix members under 18 and adults.

## Reposts, AI marks, Build discovery and private communities

- **Reposts and quote posts:** when you repost, your followers see it in Following, and the author is told. A quote post is a normal post that shows the original.
- **"AI slop" marks:** we store who marked which post. Marks are never shown by name. After 15 members mark a post, the label shows only to its author and moderators until a moderator confirms it; then everyone sees it. For authors under 18 the label is the gentler "Used AI, needs improvement".
- **Build discovery:** when you list a build we store the tagline, description, links and logo you give, and who upvoted it. Upvote counts are public; who voted is not. Before a listing goes up, Cleed's AI (Workers AI, run by Cloudflare) reads it with the build post to point out fields to fix, and gives an estimate shown beside the listing. The estimate doesn't change the ranking. We also record when a listing holds a top 4 place, to award README badges.
- **Private communities:** posts in a private community are shown only to its members, and are left out of search, profiles and the public feeds. Invite links are stored as a one-way hash.

## Feedback forms

- **What we store:** a builder can share a feedback form about their build. When you answer one, we store your answers and when you sent them. If you're signed in, we also store which account answered, so you can answer only once and your answers are deleted with your account. If you're signed out, we store no account, IP address or device with your answers.
- **Who sees them:** only the builder who made the form, and they never see your name or handle. Don't put personal details in your answers.
- **AI reports:** the builder can ask for a report. Cleed's AI (Workers AI, run by Cloudflare) reads the answers and writes a short summary. No AI is trained on them.
- **Shared reports:** the builder can share a view-only link to the report. It shows the summary and counts, never the answers themselves. The builder can turn the link off at any time.
- **Retention:** answers stay until the builder removes them or deletes the form or the build, or until you delete your account (if you answered signed in). Answers sent while signed out can't be traced back to you, so ask the builder to remove them.
- **Your copy:** your data export includes the answers you sent while signed in, and the forms you made with their answers.

## Teens

For members under 18 we get a parent's or guardian's consent, turn off personalisation, hide Mature content, force swear masking on and keep profiles out of search engines. See [Teen Safety and Parental Consent](/legal/teens).

## Changes

We'll tell you before material changes and show what changed.

## Changelog

- **1.8 (16 Dec 2026):** Build discovery: the AI listing check and estimate, and top 4 badges.
- **1.7 (16 Dec 2026):** Added feedback forms: what is stored when you answer, who sees answers, AI reports, shared report links and retention. Turnstile also checks signed-out answers.
- **1.6 (16 Dec 2026):** Security data is processed on consent and to meet legal duties, not as a "legitimate use". Added what happens if there's a data breach. Refers to the DPDP Rules, 2025.
- **1.5 (15 Dec 2026):** Uploaded images are stored with Backblaze (B2) and served from cleed.fyi. Deleted images are permanently removed from storage within 7 days.
- **1.4 (13 Dec 2026):** GIF images load from GIPHY's servers, which see viewers' IP addresses; added the Show GIFs only after a tap setting. AI slop labels wait for a moderator before they are public.
- **1.3 (13 Dec 2026):** Cleed moved to cleed.fyi. Named Resend as the email provider and said what it receives.
- **1.2 (13 Dec 2026):** Added GIF search through GIPHY, chat photo expiry, compressed old messages, group chats, reposts, AI marks, Build discovery and private communities.
- **1.1 (13 Dec 2026):** Added Direct messages: what is stored, encryption, who can read messages, Trusted colleagues and retention.
- **1.0 (13 Dec 2026):** First version.
