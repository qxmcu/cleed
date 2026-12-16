# Cleed build spec

Everything an AI coding tool or a designer needs to build Cleed without missing a screen, state or option. The Blueprint tab says *why*; this tab says *exactly what*.

## Read this first

Build one screen or flow at a time. Paste its section, plus the tokens, components and permissions sections, into your AI tool as the spec. A screen isn't finished until it passes the definition of done below.

**Rules for AI tools and designers**

1. Never invent a feature, option or screen that isn't here. If something seems missing, add it to this spec first, then build it.
2. Every screen must handle all 6 states: **loading, empty, partial, error, no permission, and signed out**. A screen with only the happy path isn't done.
3. Every action that changes data needs: a disabled-while-saving button, a success toast or inline confirmation, an error message with a retry, and a server-side permission check.
4. Every destructive action (delete, ban, leave, unlink) needs a confirm dialog naming exactly what will happen. Account and community deletion require typing the name.
5. Use only the design tokens. No raw hex values, no shadows, no #FFFFFF.
6. Mobile first: design at 360 px, then 768 px, then 1200 px.
7. Every page has a `<title>`, meta description, canonical URL and OG image.

**Decisions from the kickoff review (12 Dec 2026)** are folded into the sections below. In short: 8 flairs; no home-feed For you tab until v1.1 (the News For you tab stays); profile tabs Builds · Posts · Career · Skills · Feedback · Marks; Markdown rendered and sanitised at write time; Top and Discussions sorted by precomputed, indexed columns; D1 counters instead of any analytics script; Turnstile is the only third-party script; 3 scheduled jobs (in GitHub Actions); 16 illustrations.

**Hosting:** the Worker is named `cleed` and served at `https://cleed.fyi`. Canonical URLs, OG URLs and the sitemap use a single `PUBLIC_ORIGIN` setting (`https://cleed.fyi`). The old `https://cleed.qxmcu.workers.dev` address answers with a 301 to the same path on cleed.fyi (308 for writes), except `/api/health`.

**Definition of done (every screen)**

- [ ] All 6 states designed and built
- [ ] Works at 360 / 768 / 1200 px
- [ ] Keyboard-only usable; visible focus; screen-reader labels; contrast AA
- [ ] Under-18, signed-out, Member, Builder, mod and admin views checked
- [ ] Server enforces every permission the UI hides
- [ ] Analytics event named and fired (see QA checklist)
- [ ] Copy follows the microcopy rules
- [ ] Tested on a low-end Android phone with throttled 3G

## Sitemap

These are all of Cleed's routes. Visibility: **Public** = anyone, including signed-out visitors and search engines; **Member** = signed in; **Builder**, **Mod** and **Admin** as in the permissions matrix. Every Public page is server-rendered.

| Route | Screen | Visibility |
| --- | --- | --- |
| `/` | Landing (signed out) or Home feed (signed in) | Public |
| `/latest`, `/top`, `/following`, /discussions | Feed tabs | Public (Following: Member) |
| `/ship-friday` | This week's launch board + past winners | Public |
| `/p/:id/:slug` | Post page | Public (Mature: 18+ only) |
| `/b/:id/:slug` | Build page | Public |
| `/b/:id/feedback` | All feedback on a build | Public, unless the author made it private |
| `/hub/:slug` | Project hub | Public |
| `/@:handle` | Portfolio profile | Public (teens: hidden from search engines) |
| `/@:handle/builds`, `/@:handle/posts`, `/@:handle/career`, `/@:handle/skills`, `/@:handle/feedback`, `/@:handle/marks` | Profile tabs | Public |
| `/c` | Communities directory | Public |
| `/c/:slug` | Community feed | Public |
| `/c/:slug/about` | Rules, mods, modlog link | Public |
| `/c/:slug/modlog` | Community modlog | Public |
| `/c/:slug/mod` | Community mod queue + settings | Mod of that community |
| `/c/new` | Create community | Any member who can post (one a day, up to 3 owned) |
| `/news`, `/news/for-you` | News list | Public (For you: Member) |
| `/news/:id/:slug` | News item: reader (Tier A) or brief (Tier B) + discussions | Public |
| `/stack/:tag` | Builds using a tool | Public |
| `/search?q=` | Search posts, builds, people, communities, news | Public |
| `/new` | Editor (post, discussion, build, devlog) | Member (builds: Builder) |
| `/edit/:id` | Edit post | Author |
| `/notifications` | Notification centre | Member |
| `/bookmarks` | Saved items + folders | Member |
| `/settings/*` | 9 settings pages (see Settings) | Member |
| `/signin` | Sign-in options | Public |
| `/onboarding/*` | 5 onboarding steps | New member |
| `/consent/:token` | Parent consent page | Parent with the link |
| `/verify-builder` | Builder verification options | Member |
| `/appeal/:caseId` | Appeal a moderation action | The affected member |
| `/modlog` | Site-wide modlog | Public |
| `/admin/*` | Admin console (8 pages, see Moderation) | Admin, with an OAuth sign-in in the last 24 hours |
| `/promises`, `/about`, `/status`, `/changelog` | Trust pages | Public |
| `/features` | Every feature, one line each, in five groups | Public |
| `/legal/terms`, `/legal/privacy`, `/legal/guidelines`, `/legal/moderation`, `/legal/teens`, `/legal/copyright`, `/legal/grievance`, `/legal/moderators`, `/legal/brand`, `/legal/cookies`, /legal/ai-content, /legal/requests, /legal/retention, /legal/security, /legal/disclaimer, /legal/accessibility, /transparency | Legal pages | Public |
| `/discover` | Discover builds, the product leaderboard: Today, This week, This month, All time, New | Public |
| `/discover/new` | List a build or edit its listing, AI estimate, README badges | The build's author |
| `/badge/top/:postId/:board.svg` | Earned top-4 README badge | Public, while the listing is up |
| `/forms`, `/forms/new`, `/forms/:id` | Custom feedback forms: list, new, manage (share, report, answers, edit) | The build's author |
| `/f/:slug` | Answer a custom feedback form | Public, anyone with the link (noindex) |
| `/r/:token` | View-only feedback report | Anyone with the link, until the author turns it off (noindex) |
| `/badge/feedback.svg` | README badge image | Public |
| `/export/:token` | Data export download | The account owner |
| `/rss/*.xml`, `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`, `/sw.js` | Machine files | Public |
| `/api/*` | JSON API (see API) | Varies |

## Layout and navigation

The same shell wraps every page: a slim top bar, a centre column, and on wide screens a left nav and a right rail. On phones the left nav becomes a bottom bar.

| Breakpoint | Layout |
| --- | --- |
| < 768 px (phone) | Top bar + single column (max 640 px) + bottom bar |
| 768–1199 px (tablet) | Top bar + collapsible icon-only left nav + centre column |
| ≥ 1200 px (desktop) | Top bar + left nav (240 px) + centre column (640 px) + right rail (300 px) |

**Top bar (all sizes)**

- Left: `cleed.` wordmark (desktop) or `c.` icon (phone), linking to `/`.
- Centre (desktop): a search field, capped in width and set to the left of centre so it does not leave a wide gap in the middle of the bar. No keyboard shortcut. Phone: search icon that opens a full-screen search.
- Right, signed out: **Sign in** button.
- Right, signed in: **New** button (opens a menu: Post, Discussion, Build, Devlog), the notification bell with an unread count (shows 9+ above 9), and the avatar menu.
- Avatar menu: Profile, Bookmarks, Settings, Help and legal, Sign out. Admins also see Admin; community mods see Mod queues. There is no theme menu and no keyboard shortcuts dialog.

**Left nav (desktop) / bottom bar (phone)**

| Item | Desktop | Phone bottom bar |
| --- | --- | --- |
| Home | ✓ | ✓ |
| News | ✓ | ✓ |
| New (+) | In the top bar | ✓ (centre, terracotta) |
| Communities | ✓, plus your joined communities listed below | ✓ |
| Ship Friday | Hidden until Cleed has enough members (`SHOW_SHIP_FRIDAY` in `src/lib/shared/features.ts`) | Hidden |
| Notifications | In the top bar | ✓ (bell with count) |
| Bookmarks | ✓ | In the avatar menu |

The bottom bar hides while scrolling down and reappears on scroll up. It never covers the editor's Post button.

The desktop left nav can be collapsed to icons with a button at its foot, and "Your communities" under Communities can be expanded or folded away. Both choices are kept in essential cookies (`cleed_nav`, `cleed_nav_communities`, 1 year) so the page renders the same way on the next visit.

**Right rail (desktop only)**

- Signed out: a "What is Cleed?" card with a Sign in button.
- Signed in: "Needs feedback" (3 builds waiting for reviews) and trending news for your interests. Ship Friday top 3 joins these when Ship Friday is shown.
- Small links at the bottom of the rail: About, Changelog, Terms, Privacy, Guidelines, Grievance, Legal.

**Footer (phones and signed-out pages)**

Two columns. Cleed: About, Changelog, News. Legal: Terms of Service, Privacy Notice, Community Guidelines, Cookie Notice, Grievance Officer, All legal pages. A bottom line with the year and "Essential cookies only". No theme toggle: Cleed has one dark theme.

**Global banners (top of the centre column, one at a time, most important first)**

1. Account restricted (read-only, cool-off timer, appeal link).
2. Teen account awaiting parent (with a Resend link button).
3. Viral mode or maintenance ("Cleed is very busy; posting may be slow").
4. Terms updated (with a link to the summary of changes, dismissible).
5. Turn on notifications (shown once, after your first post; dismissible).

## Design tokens and components

Build these components once, with every state, before any screen. Screens only combine them. Redesigned 16 Dec 2026 (john): a quiet, plain web-tool look. One dark theme, hairline borders, small radii, no shadows, gradients or grain. All values live in `src/lib/styles/tokens.css`; components use only these variables.

**Colours (one theme)**

| Token | Value | Use |
| --- | --- | --- |
| `--well` | #0E0D0C | Deepest fill: code blocks, image wells |
| `--canvas` | #141312 | Page background |
| `--surface` | #1D1B19 | Cards that need a fill, chat bubbles, current nav item |
| `--raised` | #2E2B28 | Menus, dialogs, selected chips |
| `--rule` / `--rule-strong` | #2F2C29 / #423D38 | Hairlines and control borders |
| `--text` | #ECE8E1 | Body text |
| `--muted` | #9A948C | Secondary text, captions |
| `--accent` / `--accent-text` | #C65D3B / #DF8265 | Terracotta: small signals only (unread squares, current-item bars, focus ring, launched status). Never a large fill. |
| `--primary` / `--on-primary` | #ECE8E1 / #141312 | The one primary button per screen: light fill, dark text |
| `--danger-text` | #DF8265 | Error messages |
| `--tone-*` | muted terracotta, ochre, olive, blue, clay | Initial tiles and community markers |

Stylelint enforces the rules: raw hex only in `tokens.css`, no `box-shadow`, no gradients, and `color` / `fill` never set to `--canvas` or `--well` (text on those would vanish).

**Scales**

| Scale | Values |
| --- | --- |
| Spacing (px) | 4, 8, 12, 16, 24, 32, 48, 64 |
| Type | Geist Sans (self-hosted) for headings: 28 page title (the h1 never goes above 28 px), 22 section, 19 card title, 17 small heading. Inter for everything else: 15 body, 13 secondary, 12 captions. Monospace (`--font-code`, the system monospace) only for real code. Line height 1.5 body, 1.25 headings. |
| Radius | 2 px inputs and small items, 3 px cards and buttons; 999 px only for avatars that are photos |
| Borders | 1 px `--rule` for dividers and list rows; 1 px `--rule-strong` around secondary buttons, inputs and chips |
| Interaction | `--hover` text at 6%, `--pressed` text at 10%, `--selected` text at 9%, `--focus-ring` terracotta text colour |
| Icons | Lucide, 1.5 px stroke, 20 px (16 px inline) |
| Tap targets | At least 44 × 44 px (controls can look 36 px tall on fine pointers and grow to 44 px on touch) |
| Max widths | Text 640 px, settings forms 560 px, feed 680 px, admin tables full width |

**Interaction style.** Buttons: primary is a light fill with dark text (one per screen); secondary is transparent with a 1 px border; ghost is text only; danger is terracotta text. Chips, tabs and segmented controls are square-cornered with a hairline border; the selected one gets the raised fill and a text-colour border. Lists are hairline rows rather than filled cards. Keyboard users see a 2 px focus ring in `--focus-ring` via `:focus-visible` only; it never appears on mouse clicks or taps. This ring is required for accessibility, so don't remove it.

**Components (each needs every state listed)**

| Component | Variants | States |
| --- | --- | --- |
| Button | Primary (light fill, dark text, one per screen), Secondary (transparent, 1 px border), Ghost (text only), Danger (terracotta text) | Default, hover, pressed, focus, disabled, loading (spinner, label kept) |
| Text input / textarea | Single line, multi-line with counter, search | Empty, filled, focus, error with message, disabled, read-only |
| Select, checkbox, radio, toggle | — | Default, checked, focus, disabled, error |
| Tag input | Stack tags, interests | Empty, suggestions open, max reached (10), invalid tag |
| Tabs | Page tabs, segmented control | Active, inactive, focus, with count badge |
| Avatar | 24, 32, 48, 96 px; hairline frame on profile headers | Image, loading (blur), fallback initials on a muted tone |
| Badges | Builder, Mod, Admin, OP, New here, Mature, AI-assisted, Collaborator | Plain; tooltip explaining each |
| Flair chip | 8 flairs (Show & Tell, Devlog, Engineering, Design, AI Workflow, Discussion, Ask, News), each using one of the 5 accent colours (shared) | Default, selected, disabled |
| Vote control | Up + down, upvote-only | Neutral, upvoted, downvoted, downvote disabled (weekly limit, with tooltip), own post (disabled), signed out (prompts sign-in) |
| Post card | Micro-post, devlog, news share, community post | Normal, Mature blurred, held (author only), removed ("Removed by mods" stub), deleted ("Deleted by author" stub), pinned |
| Build card | Large (featured), compact (lists) | With cover, without cover (plain placeholder with the build's initial), WIP / Launched / Idea status |
| News card | Tier A, Tier B | Unread, read, "Why you see this" open |
| Community card, person card | — | Joined / not joined, followed / not followed |
| Feedback form | Quick (ratings only), full review | Empty, partially filled, too short (counter), submitting, submitted, already reviewed (edit) |
| Markdown renderer | Rendered and sanitised once when the post or comment is saved (raw HTML off, allowlist sanitiser that needs no DOM); pages serve the stored HTML | Headings, lists, quotes, tables, code (syntax highlight + copy button), images, embeds (GitHub repo; YouTube links shown as a link card that opens YouTube in a new tab, never embedded), masked words |
| Image | Inline, cover, gallery | Blur placeholder, loaded, failed (retry), lightbox open |
| Mature overlay | — | Hidden for adults who haven't turned on "Show Mature posts" (the default); blurred with "Mature: tap to show" for adults who have; hidden entirely for under-18s and signed-out visitors |
| Masked word | — | Masked (`f***`); tap to reveal only for adults with masking off |
| Dialog / bottom sheet | Info, confirm, danger confirm, form | Open, submitting, error |
| Toast | Success, error, info, undo | Auto-hide after 4 s; undo toasts stay 8 s |
| Menu / dropdown, tooltip | — | Open, keyboard-navigated |
| Skeleton | Card, list row, profile header | Shimmer off when reduced motion is on |
| Empty state | Title + one sentence + one action, in a hairline box (no illustration) | — |
| Load more | Button, keyset-paginated | Idle, loading, no more ("You're all caught up") |
| Report dialog | Post, comment, user, community | Pick reason → optional note → sent. Reasons: Spam or scam · Attacks a person · Harassment or threats · Sexual content · Self-harm · Personal info (doxxing) · Malware or phishing · Impersonation · Fake role or impersonation (career entries only) · Breaks community rule (pick the rule) · Something else |
| Share sheet | Copy link, X, LinkedIn, Bluesky, WhatsApp, native share on phones | Copied (toast) |
| Mark (stamp) | 8 Marks | Earned (colour), locked (outline + how to earn) |
| Countdown chip | Self-promo cooldown, cool-off timer | Counting, done |
| Progress bar | Onboarding steps | Step n of 5 |
| Banner | The 5 global banners | Dismissible or not, per banner |

## Screens: landing, sign-in, onboarding, teen consent

### Landing (`/`, signed out)

**Goal:** in a few seconds a visitor knows what Cleed is for, told plainly, without selling it or implying a large existing user base.

Signed-out pages (the landing page, sign-in and public pages) show no left nav, bottom bar or right rail: top bar and footer only. The app navigation appears once the visitor signs in.

Redesigned 16 Dec 2026 (john). Real data only: no example, seeded or made-up names, builds, reviews or numbers anywhere. In this order, nothing else:

1. **Introduction:** the h1 "Cleed is a place to share what you're building and get feedback on it.", two short plain paragraphs (the portfolio that builds up from what you post; reviews from other builders), one large primary **Join Cleed** button (to sign in) and the line "Sign in with GitHub, Google, Discord or GitLab."
2. **Features:** a short list of what members can do, as label and one line.
3. **Reviews:** how a review works, beside a static picture of the review form (four 1–5 ratings and a Yes / Maybe / No answer).
4. **Moderation:** public log, appeals, people make the final call; a link "Read the moderation log" to `/modlog`.
5. **Ship Friday:** only when `SHOW_SHIP_FRIDAY` is on (off until Cleed has real members), and then only with 3 or more real entries this week.
6. **Built on Cleed:** up to 3 builds or devlogs with at least 1 piece of feedback (a review on a build, a comment on a devlog) or 3 upvotes, or featured by an admin (post menu › Feature on the landing page). Never untitled, Mature, private-community or under-18 posts. Hidden when fewer than 3 qualify.

Each row is a label column and a content column on tablet and desktop, stacked on phones, separated by hairlines. No illustrations, collages, scroll reveals or animation. The landing does not mention open source or donations. The site footer carries the legal links.

**`/features`:** every feature once, one line each, under Build and share, People and careers, Talk, Stay in the loop, and Safety and control, ending with a **Join Cleed** button. Linked from the footer of the about page and from the landing's Features row.

### Sign in (`/signin`)

- 4 provider buttons in this order: GitHub, Google, Discord, GitLab. Each has its logo and "Continue with X".
- Under them: "New here? Signing in creates your account." plus links to Terms and Privacy.
- No Turnstile on sign-in. The OAuth provider is the bot check, and the sign-in rate limit (10 starts a minute per IP) stays. Sign-in must work with ad blockers, which block `challenges.cloudflare.com`.
- `?next=` keeps where the visitor was; only relative paths are allowed.
- **Errors:** provider cancelled ("Sign-in cancelled. Try again?"); unverified email at Google or Discord ("Verify your email with X first"); banned ("This account can't sign in. Appeal here"); under 14 (refused, nothing stored); rate-limited.
- **Already signed in with another provider whose email matches:** never merge automatically. Show "Sign in with GitHub, then link Google in Settings."

### Onboarding (`/onboarding/*`, 5 steps, progress bar, skippable except step 1)

| Step | Screen | Details |
| --- | --- | --- |
| 1 | About you | Date of birth as month and year only (only the birth month and year are collected and stored, to work out the age band: 14–17 or 18+), handle (prefilled from the provider, checked for availability live, 3–20 characters, letters, numbers and underscore), display name, Terms + Privacy checkbox with versions. Under 14 → "Cleed is for ages 14+", nothing saved. 14–17 → parent email field and the teen path. |
| 2 | Preferences | Pick 3+ interests (chips); swear masking Yes/No (adults only). |
| 3 | Your builds | GitHub/GitLab users see their public non-fork repos with checkboxes to import as builds (name, description, link and stack prefilled, editable). Others see "Add your first build" or "Verify as a Builder" options. |
| 4 | Follow people | 9 suggested builders by shared interests and city, plus 3 official communities to join. "Follow all" button. |
| 5 | First post | Launch template prefilled from an imported build, or a "Say hi" post for the welcome thread. Ends on the post page with a prompt to turn on notifications. |

Onboarding state is saved per step, so closing the tab and returning resumes at the same step.

Onboarding keeps the member in the flow on every width: the top bar shows the wordmark alone (not a link), with no side navigation, bottom bar, search, banners or footer. Legal links inside the steps open in a new tab. The server already sends a member who hasn't finished onboarding back to their step from any other page.

**Nothing is stored before step 1 passes.** The OAuth callback doesn't create a user. It puts the verified provider identity (provider, provider ID, handle, avatar, email) in a short-lived (30 min), signed, encrypted HttpOnly cookie. Submitting step 1 with an age of 14+ creates the user, identity, session and consent rows in one batch. Under 14: the cookie is cleared and nothing is written. Age is worked out conservatively from month and year (as if born on the last day of that month).

### Teen path and consent

- **`TEEN_SIGNUP_ENABLED`:** on in production since 13 Dec 2026 (parent emails go through Resend). When it is off, a 14–17 answer at step 1 shows "Cleed accounts for under-18s open soon. You can read everything without an account." and nothing is stored.
- **Teen after step 1:** a screen saying "We've emailed your parent or guardian. Until they approve, you can read everything but can't post." Buttons: **Resend email** (max 3 a day), **Change email**, **Continue reading**. A global banner stays until approved.
- **Parent page (`/consent/:token`, valid 7 days):** what Cleed is, what data is kept, what's different for teens, then the verification step (the chosen Rule 10 method), then **Approve** or **Decline**. Afterwards: "Thanks, you can withdraw anytime at `/legal/teens`."
- **Declined or expired:** the teen account and its data are deleted, and the teen sees "Your account wasn't approved" on the next visit.
- Edge cases: the parent's email equals the teen's own email → refused; a parent approving several teens is allowed; the token is used once.

## Screens: feeds, post page, editor

### Home feed (`/`, signed in)

- **Tabs:** Following (strict newest first; the default once you follow 5 people, Latest before that), Latest (everything, newest first), Top (Today / Week / Month / All), Discussions (Discussion posts only, sorted by `last_activity_at`, last 48 h), Ship Friday. A home-feed **For you** tab (interests + follows) comes in v1.1; the News page's For you tab is at launch.
- **Top** sorts by `hot_score`, which GitHub Actions recomputes hourly for posts from the last 30 days using the top score formula; the Worker never computes it per request.
- **Filter row** under the tabs: flair chips (multi-select) and a "Hide Mature" toggle (adults only).
- **Composer prompt** at the top: avatar + "What did you ship today?". Tapping it opens `/new`.
- **Card actions:** vote, comment count, Feedback (builds and self-promo only), bookmark, share, and an overflow menu (Copy link, Mute author, Hide this post, Report; plus Edit, Delete and Pin to profile on your own posts).
- 25 cards per page, then **Load more**. New posts since loading show as a "3 new posts" pill at the top; tapping it scrolls up and inserts them.
- **Empty states:** For you / Following with no follows → suggested people and communities; filters with no results → "Nothing with these filters. Clear filters".

### Post page (`/p/:id/:slug`)

1. Breadcrumb: community (if any) › flair.
2. Author row: avatar, name, handle, badges, time ("3h", exact time on hover), edited marker, "Follow" button.
3. Title (devlogs) and body (rendered Markdown), images, attached build card or news card.
4. Labels: flair, Mature, AI-assisted, feedback mode (Roast My Build, Feedback Welcome, Just Sharing).
5. Action bar: vote, **Comment**, **Feedback** (builds and self-promo posts only), bookmark, share, overflow menu.
6. **Feedback summary** (builds): average of each rating, count, and "See all feedback".
7. **Comments:** sort Best / Newest / Oldest. Nested 3 levels, then "Continue thread →". Each comment: author, OP badge, time, body, vote, Reply, overflow (Copy link, Report, Edit/Delete own, Hide this user's comments on my posts for the post author). Collapse a thread by tapping its line.
8. Comment box: Markdown, masked swears, the AI tone nudge appears before posting if needed ("This reads as personal, post anyway?" with **Edit** and **Post anyway**).

States: post deleted (stub, comments stay readable), removed by mods (stub with the modlog reason), held (author sees "Held for review", others get a 404), locked ("Comments are locked"), Mature (blurred or hidden), author banned (posts stay; name shows as "\[suspended\]").

**Discussion posts** get their own layout: a "Discussion" label above the title, comments open by default and sorted by Best, a "Join the discussion" box at the top of the comments, and no Feedback button. The author can lock or close the discussion and pin one comment as "Top answer". A link to your own build inside a discussion counts toward the self-promo cooldown.

### Editor (`/new`, `/edit/:id`)

- **Type switcher:** Post (500 characters) · Discussion (title required + Markdown body; a question or topic for the community) · Devlog (Markdown, title required) · Build (form + description).
- **Fields:** title (devlog/build), body with a Write/Preview toggle on phones and side by side on desktop, image upload (max 4, drag-drop or paste, compressed in the browser to WebP ≤ 200 KB, alt text required), link (unfurl preview), flair (required), community picker ("Main feed only" or one community, plus "Also share to main feed"), tags (AI-assisted, feedback mode), Mature toggle, project hub picker.
- **Build form:** name, one-liner (80 characters), cover image, status (Idea, WIP, Launched), links (live, repo, store; up to 4), stack tags (up to 10), collaborators (search by handle; they get a confirm request).
- **Helpers:** character counter, autosave to localStorage every 3 s ("Draft saved"), restore prompt ("You have a draft from 2h ago. Restore / Discard"), Markdown cheat sheet, Ctrl/Cmd+Enter to post.
- **Human check on a new account's first post (fail-open):** Turnstile runs invisibly while the editor (or onboarding step 5) is open; if it needs a challenge, show it inline above the Post button. It is the only third-party script Cleed loads; the CSP allows `challenges.cloudflare.com` for it and nothing else. If the widget hasn't loaded within 5 s, or siteverify rejects the token, the post is still accepted but marked unverified: it is held for review (`held_reason = human_check`; the author sees "Held for review"), and for the account's first 7 days writes go through a stricter limit (5 a minute for posts, comments and reports) and links stay blocked. When the widget is blocked, show a small, calm note beside the button: "Your ad blocker is blocking our human check. It still works, but allowing challenges.cloudflare.com helps." Never a hard error. The check runs once per account; admins skip it.
- **Checks before posting:** flair chosen; alt text present; self-promo cooldown ("Next Show & Tell in 19h 42m"); a link in the first 24 h of a new account is blocked; duplicate of your last 10 posts → "Looks like a repeat"; the AI suggests Mature if needed.
- **After posting:** go to the post page with a toast; the first-ever post triggers the notifications prompt.
- **Editing:** allowed anytime; posts edited after 10 minutes show "edited" with the time. Builds keep a version history visible to the author.

## Screens: build page, feedback, portfolio, project hub

### Build page (`/b/:id/:slug`)

1. Cover image (or an illustrated placeholder), name, one-liner, status chip, builder + collaborators.
2. Link buttons: Live, Repo, Store (only those set), each opening in a new tab with `rel="noopener nofollow ugc"`.
3. Stack tags (link to `/stack/:tag`), build score, upvote button (upvote-only).
4. **Feedback panel:** average of the 4 ratings as small bars, "Would use it" split, count, and a big **Give feedback** button. If the author made feedback private, others see only the count.
5. Description (Markdown), then devlogs from the same project hub as a timeline.
6. Discussion: posts that link this build + comments.
7. Owner-only bar: Edit, Change status, Pin to profile, Request feedback (adds to the queue if eligible), Make feedback private, Delete.

### Feedback form (opens as a dialog; bottom sheet on phones)

- **Quick feedback:** four 1–5 ratings (Idea, Design, Execution, Usefulness) + Would you use it? (Yes / Maybe / No). One tap each; Submit.
- **Full review:** the same, plus "What works" and "What I'd change" (each 40+ characters, with a live counter) and an optional screenshot.
- Only full reviews count toward Helpful karma and the feature queue; the form explains this in one line.
- You can't review your own build or one you collaborate on. One review per person per build; editing allowed within 7 days.
- **After submitting:** "Thanks! The builder will see it now." The author is notified.
- **Author view of each review:** Mark helpful, Reply (one public reply), Report. Marking helpful can't be undone after 24 h.
- **All feedback page (`/b/:id/feedback`):** sort by Most helpful / Newest / Lowest rating; filter by rating.

### Discover builds, the product leaderboard (`/discover`, `/discover/new`)

Builders list builds they already posted (docs/last-minute-add-ons.md, item 10): tagline (80), description (500), repo and live links (https only), optional square logo. Boards: Today, This week, This month (IST), All time, New, ranked by upvotes (one per member, accounts at least 7 days old, never your own). There is no human approval queue; admins can take a listing down.

- **Prompt after publishing:** when a new build goes live, its page opens a dialog "Post this on the leaderboard?" (List it / Not now), after the push prompt if that shows. It appears once (`?published=1` from the editor) and never for a build already listed or held for review. The owner bar has a "Discover listing" button for later.
- **AI listing check:** after the plain checks pass and before anything is saved, a small Workers AI model reads the listing with the build post (untrusted text inside `<listing>` delimiters, the post capped at 1,500 characters) and returns JSON: issues (field, one short sentence) and an estimate. Only clear problems are flagged: placeholder or gibberish text, text that doesn't describe this build or contradicts the post, a tagline that only repeats the name, a link plainly unrelated to the build. Issues return 422 `listing_needs_fixes` with `error.issues`; the form shows each under its field and focuses the first. The reply is schema-checked; when the model is unavailable, over its daily Neuron budget (1,000) or invalid, the plain checks decide and the listing is saved without an estimate. The check never hides, removes or ranks anything.
- **AI estimate:** an integer 1–10 with a one-sentence reason, stored with the listing and shown in each row as "AI estimate N/10" (tooltip: the AI's guess from the listing, it doesn't change the rank). The builder sees the reason on the listing page. Recomputed on every save.
- **Top-4 badges:** the hourly `discover-top` job (cleed-cron, minute 25) records who holds places 1–4 on This week (IST week) and All time, ranked as the page ranks them, counting only listings with at least 3 upvotes. A listing that keeps a top-4 place for 24 hours earns that board's badge for good; its builder gets a `discover_top` notification. Holding is sampled hourly. Badges are SVGs at `/badge/top/<postId>/all.svg` and `/badge/top/<postId>/week-<YYYY>-W<NN>.svg` ("cleed | Top 4 · all time", "cleed | Top 4 · week of 14 Dec 2026"), served with the same headers as the feedback badge (1-hour cache) only while the listing is up and the build is live; anything else is 404. The listing page lists earned badges with Markdown and HTML snippets linking to the build.

### Custom feedback forms (`/forms`, `/f/:slug`, `/r/:token`)

A build's author can make up to 3 forms per build (20 in all) to ask their own questions, and share the link anywhere. Separate from the structured Feedback form above: answers don't count toward the build score, karma or any queue.

- **Making a form (`/forms/new`, from the owner bar's "Feedback form" button or the account menu):** pick one of the author's live builds; title (80), optional intro (500); start from a template (First impressions, What to fix, Blank); up to 15 questions, each Short answer (200), Long answer (2,000), One choice, Several choices (2–8 options of 80) or Rating 1–5, each optionally required. Questions can be moved, removed and edited until the first answer arrives; after that only the title, intro and Taking answers switch change.
- **Answering (`/f/:slug`):** anyone with the link, signed in or out. Signed-out visitors pass Turnstile and the per-IP write limit; members answer once per form and can't answer their own. Required answers and lengths are checked in the browser and again on the server, with the error under the question. Notice beside Send: "Your answers go to the builder without your name. Don't include personal details. See the Privacy Notice." States: sent, already answered, own form, closed, full (500 answers), not found.
- **Manage (`/forms/:id`):** Share (form link with Copy, Taking answers toggle, README badge with Markdown and HTML snippets), Report, Answers (tallies per question, then each answer without the name of who sent it, newest first, 25 a page, Remove), Edit and Delete (confirm dialog).
- **AI report:** "Write report" needs 3 answers; "Update report" only when new answers arrived since the last one. Workers AI reads the answers as data inside delimiters (each capped at 300 characters, 12,000 in all) and returns JSON in a fixed template: Summary (≤ 90 words), What people liked, Top problems, Requested fixes (≤ 5 each), Suggested next steps (≤ 3), then the counts per question. The JSON is schema-checked; invalid output = "The report couldn't be written. Try again later." A daily Neuron budget answers 503 when spent. Labelled "AI summary, check it against the answers".
- **Sharing the report:** a toggle makes a view-only link `/r/<24-character token>` showing the title, build, summary, lists and counts, never the answers. Turning it off ends the link; turning it on again makes a new one. "Save as PDF" uses the browser's print with a light print style.
- **README badge:** `/badge/feedback.svg` ("cleed | Give feedback"), an SVG served with `image/svg+xml`, nosniff, `default-src 'none'; sandbox` and a 1-day cache, no cookies. Snippets link it to the form.
- **Data:** answers from members keep the account id (for one answer each and deletion with the account) but the author never sees it; no IP address or device is stored. Answers are in the data export (sent and received). Deleting the build deletes its forms.

### Portfolio profile (`/@:handle`)

- **Header:** cover pattern (cut-out motif in the member's accent colour), avatar in a paper-cut frame, name, handle, badges, Craft rank, one-liner, city, links (website, GitHub, X, LinkedIn, Behance, Dribbble, itch.io, YouTube), "Open to: collabs / work", join date, follower and following counts.
- **Header actions:** Follow / Following, Share, overflow (Copy link, Mute, Block, Report). Own profile: Edit profile, Customise, Download PDF.
- **Featured builds:** up to 6 large buttons (cover + name + one-liner). Own profile in edit mode: drag to reorder, pin and unpin.
- **Tabs:** Builds (sorted by build score, toggle to Newest) · Posts · Career · Skills · Feedback (feedback given; only reviews the authors made public) · Marks.
- **Side blocks:** Shipping record (launches by month as a row of small stamps), Feedback record ("Gave 42, 31 helpful"), Stack (top 8 tools), joined communities.
- **Customise sheet:** accent colour (5 options), cut-out motif (6 options), pick featured builds, show or hide each side block.
- **Download PDF:** a print-styled single page with the header, featured builds, stack and links; generated by the browser's print dialog.
- **States:** new member with no builds (empty state: "Import from GitHub" / "Post your first build"); blocked by the viewer ("You blocked this person. Unblock"); suspended member ("This account is suspended" and content hidden); teen profile (no age shown; `noindex`).

### Project hub (`/hub/:slug`)

- Name, description, owner and collaborators, stack, the latest build card, and a timeline of every devlog and build in the hub, newest first.
- Owner: Edit, Add existing post, Archive hub. Anyone: Follow hub (get notified of new devlogs).

### Career profile: experience, education and more

Every member can build a LinkedIn-style career profile by hand: work experience, education, certifications, volunteering, awards, languages and skills. Importing from LinkedIn is an optional shortcut, not a requirement. All sections are optional and each entry has its own visibility (Public, Members only, Only me).

**Sections and their fields**

| Section | Fields (\* = required) |
| --- | --- |
| Experience | Title\*, employment type (Full-time, Part-time, Internship, Freelance, Self-employed, Contract, Apprenticeship), organisation\* (free text with suggestions from other members' entries), location, location type (On-site, Hybrid, Remote), start month/year\*, end month/year or "I currently work here", description (up to 2,000 characters, Markdown lite), skills used (tags), linked builds (pick from your builds), media links (up to 3) |
| Multiple roles at one place | Entries with the same organisation are grouped under it with a vertical line, newest role on top ("Zoho · 2 yrs 3 mos") |
| Education | School\* (free text with suggestions), degree (e.g. B.Tech, Class XII), field of study, start and end year (or "Currently studying"), grade (optional, e.g. CGPA 8.4), activities and clubs, description, linked builds |
| Licences and certifications | Name\*, issuing organisation\*, issue date, expiry date or "Doesn't expire", credential ID, credential URL |
| Volunteering | Role\*, organisation\*, cause (chips: Education, Environment, Health, Tech for good, Other), dates, description |
| Honours and awards | Title\*, issuer, date, associated with (an experience or education entry), description (e.g. "Winner, HACK'TVM 2026") |
| Languages | Language\*, proficiency (Elementary, Limited working, Professional working, Full professional, Native or bilingual) |
| Skills | Up to 5 skills, each with an optional level (Learning, Comfortable, Advanced, Expert), shown on the profile's own Skills tab and as chips under the header. Adding a sixth is blocked with "You can add up to 5 skills". Each skill shows how many of the member's builds use it, counted automatically from build stack tags. No endorsement buttons, because they're easy to farm. |
| Courses (optional) | Course name\*, number, associated with an education entry |

**Editing (Settings › Profile › Career, or the pencil icons on your own profile)**

- Each section has **+ Add** and a list of entries with drag handles to reorder, Edit and Delete. Delete asks for confirmation and offers Undo for 8 seconds.
- Forms open as a full-screen sheet on phones and a dialog on desktop. Dates use month + year pickers. Validation: end can't be before start; "current" entries have no end date; URLs must be https.
- Drafts autosave locally, like the post editor.
- **Header choices:** "Show in my profile header" lets the member pick one current experience ("Frontend intern at Zoho") and/or one current education entry ("B.Tech CSE at CET Trivandrum"). Students will usually show their school.
- **Master toggles:** "Show my career section" (off hides every section from others) and per-section show/hide.
- **Onboarding shortcut:** step 3 also offers "Add your school or current job" with a 2-field quick form (organisation + title or degree).

**How it shows on the profile**

- A **Career** tab (mobile) or a set of side blocks (desktop) in this order: Experience, Education, Licences and certifications, Skills, Honours and awards, Volunteering, Languages, Courses. Empty sections don't appear.
- Each section is an editorial vertical timeline with a thin cream line and small dots, newest first, descriptions collapsed to 2 lines with "More". Durations are calculated ("Jun 2026 – Present · 7 mos").
- Linked builds appear as small build chips inside the entry, so a job or course connects to real work.
- Every entry shows a muted "Self-reported" note. (Work-email verification stays hidden in production until an email provider is connected.) A current job can earn a **"Verified at company.com"** badge: the member enters a work email at that company's domain (free email domains refused), receives a 6-digit code, and Cleed stores only the domain, date and a hash of the email. It expires after 12 months unless re-verified. A credential URL on a certification is shown as "View credential" but isn't verified.
- Teen accounts default every entry to Members only; their profiles are hidden from search engines anyway.
- The portfolio PDF includes all Public career sections.

**Optional: import from LinkedIn**

LinkedIn's sign-in shares only name, email and photo, so the import uses the member's own LinkedIn data download, read entirely in their browser and never uploaded. Scraping LinkedIn is against its terms and never used.

1. A guided sheet with screenshots: LinkedIn → Me → Settings & Privacy → Data privacy → Download your data → choose the archive that includes Positions and Education (request the larger archive if they're missing) → wait for LinkedIn's email.
2. Drop the ZIP (or the CSVs) into Cleed. The browser reads `Positions.csv`, `Education.csv`, `Certifications.csv`, `Languages.csv`, `Skills.csv`, `Honors.csv` and `Volunteering.csv` if present, and ignores everything else. Consent line: "Cleed reads this file on your device and saves only the entries you choose."
3. Review screen grouped by section; every entry ticked by default with Edit and a visibility picker; unreadable rows say "Couldn't read this row — add it by hand".
4. Save selected. Re-importing shows only new or changed entries and never overwrites manual edits.

**Data and API**

- Table `career_entries`: id, user\_id, kind (`experience`, `education`, `certification`, `volunteering`, `award`, `language`, `skill`, `course`), title, organisation, details (JSON for kind-specific fields like employment type, degree, grade, proficiency, credential ID), start\_month, end\_month, is\_current, description, visibility, show\_in\_header, source (`manual`, `linkedin_import`), verified\_domain, verified\_at, email\_hash, sort\_order. Table `career_entry_builds` links entries to builds.
- Endpoints: `GET /users/:handle/career` (filtered by viewer), `GET/POST /me/career`, `PATCH/DELETE /me/career/:id`, `PUT /me/career/order`, `PUT /me/career/settings` (master and per-section toggles, header picks), `POST /me/career/import` (parsed JSON from the browser, max 300 entries), `POST /me/career/:id/verify`, `POST /me/career/:id/verify/confirm`, `GET /suggest/organisations?q=`.
- Consent type `career_import` is recorded when a LinkedIn import is saved. The Privacy Notice lists career details as optional data.

**Edge cases:** overlapping jobs are allowed; a job with no organisation ("Self-employed") is allowed; non-Latin names display correctly; very long descriptions collapse; deleting a build removes its chip from career entries; reports get a "Fake role or impersonation" reason, and mods can remove an entry or a verified badge.

## Screens: communities, news, search, notifications

### Communities directory (`/c`)

Search box, sort (Most active, Newest, A–Z), category chips, and community cards (banner, name, one-liner, member count, posts this week, Join button). A "Create a community" button shows for eligible members; others see why they can't yet ("You can create one community a day." or "You own 3 communities already.").

### Community page (`/c/:slug`)

- **Header:** banner, icon, name, one-liner, member count, Join / Joined (menu: Leave, Mute), Share, notification level (All posts, Highlights, Off).
- **Tabs:** Posts (Hot, New, Top) · About (description, rules numbered, mods list, created date, modlog link).
- **Composer** pre-set to this community; shows the community's rules in a collapsible box before posting.
- **Pinned posts:** up to 3 at the top.
- **States:** archived ("Read-only since…"), banned from this community ("You can read but not post. Appeal to the mods"), Mature-enabled community behind a one-time 18+ notice, empty community ("Be the first to post").

### Create community (`/c/new`)

Name (unique, 3–21 characters) and slug, one-liner, description, category, banner (generated pattern; pick colour and motif), rules (add up to 10, drag to reorder, each a title + explanation), allowed flairs and post types, Mature allowed (yes/no), then accept the Moderator Agreement. Preview before Create.

### News (`/news`, `/news/for-you`)

- **Tabs:** For you (members) · Latest · Most discussed. **Filter chips:** All, India, AI, Security, Web, Open source.
- **News card:** source logo + name, time, headline, the feed excerpt or a "AI summary" labelled brief, topic chips, discussion count, buttons for **Read** (Tier A) or **Read at source** (Tier B), **Discuss**, bookmark, and "Why you see this" (shows the matching interest + "Less like this").
- **News item page:** Tier A shows the full text in Cleed's reader with the source and licence credited at the top. Tier B shows headline, excerpt, AI brief and a big Read at source button. Both list Cleed discussions about the item and a Discuss button.
- **States:** source temporarily failing (items keep their last version); no items for the chosen filters.

### Search (`/search`)

- One box; results grouped into tabs: Top · Posts · Builds · People · Communities · News. Filters: flair, date range, community, stack tag.
- Typing shows suggestions after 2 characters (people and communities first). Recent searches are kept on the device only.
- Mature results are hidden for teens and signed-out visitors. Empty state: "No results for 'x'. Check spelling or try a broader word."

### Notifications (`/notifications` and the bell dropdown)

- **Bell dropdown:** latest 10, "Mark all as read", "See all".
- **Full page tabs:** All · Feedback · Replies · Mentions · Mod.
- **Grouping:** "Asha and 4 others upvoted your build"; replies grouped per post.
- Each item: icon, text, time, unread dot, link. Swipe left on phones (or an overflow menu) to mark read or turn off that type.
- Kept for 30 days. Empty: "Nothing yet. Post a build to get feedback."

## Screens: settings

Settings has 9 pages. Phones show them as a list that opens each page; desktop shows a left list with the page beside it. Every page saves per field with an inline "Saved" tick, except destructive actions, which use a confirm dialog.

| Page | Route | Everything on it |
| --- | --- | --- |
| Profile | `/settings/profile` | Avatar upload (crop to square), display name, handle (change allowed once per 30 days; old handle redirects for 30 days), one-liner, bio, city, links (up to 8), Open to (collabs / work), career sections (experience, education, certifications, volunteering, awards, languages, skills, courses; add by hand or import from LinkedIn; per-entry visibility, header picks, show/hide toggles), accent colour, cut-out motif, side blocks to show |
| Preferences | `/settings/preferences` | Swear masking (adults only), show Mature posts (adults only), interests (edit chips), default feed tab, "Learn from what I read" (adults only), reduce motion |
| Notifications | `/settings/notifications` | A grid of event × channel (Bell, Push, Telegram, Discord) with toggles; quiet hours (default 22:00–08:00 IST); "Bundle pushes" (max 1 per 10 minutes); list of push-enabled devices with Remove; Send test notification |
| Connections | `/settings/connections` | Telegram (Connect → opens the bot with a one-time code; Disconnect), Discord webhook URL (paste, test, remove), GitHub/GitLab repo sync (re-import, auto-draft devlogs from releases on/off) |
| Sign-in methods | `/settings/sign-in` | Linked providers with Link / Unlink (can't unlink the last one), a tip to link 2 so you're never locked out, Builder status and how it was verified, Verify as Builder |
| Privacy and safety | `/settings/privacy` | Blocked users, muted users, muted words (up to 50), people hidden from your posts' comments, who can @mention you (Everyone / People I follow), allow search engines to show my profile (adults only; teens always off) |
| Sessions | `/settings/sessions` | Active sessions (device, browser, city from IP, last active) with Sign out each and Sign out everywhere else |
| Your data | `/settings/data` | Request export (JSON + Markdown + images, ready in minutes, link valid 7 days, shown here and sent to the bell), consent records (teens and parents), Terms and Privacy versions you accepted |
| Delete account | `/settings/delete` | What gets deleted vs kept (comments become "\[deleted\]"), option to export first, type your handle to confirm, 14-day grace period with Cancel deletion, then a permanent wipe |

**Edge cases**

- Changing handle: block reserved words (admin, mod, cleed, support, official) and recently freed handles for 30 days.
- Unlinking a provider used for Builder verification keeps Builder status (it's already proven).
- Teen accounts: Preferences hides adult-only options; Privacy shows "Your profile is hidden from search engines while you're under 18."

## Screens: moderation, admin, community mod tools

The server requires an active admin session for every admin page and API, and that session must have signed in (or re-confirmed a linked provider at `/reauth/admin`) within the last 24 hours; otherwise pages redirect to the re-sign-in page and come back, and `/api/admin/*` answers 401 `reauth_required`. Every admin session start sends the founder a Telegram and push alert with the time and device (no IP). Every action asks for a reason, writes to `moderation_actions`, and appears in the public modlog with usernames hidden.

### Admin console (`/admin/*`, 8 pages)

| Page | What's on it |
| --- | --- |
| Dashboard | Today vs limits as bars: Worker requests, D1 rows read and written, KV writes, Workers AI Neurons, emails sent, push failures. Queue sizes, sign-ups, first posts, day-7 returns. Red when any limit passes 70%. |
| Queue | One list of everything needing a human: held posts, reports, AI flags, appeals, community escalations. Filters by type and age; oldest first; overdue items (legal timers) in red. |
| Queue item view | The content (with edits history), AI labels + reasons + confidence, reports with reporter notes and report-trust, the author's history (strikes, past actions, account age), and the action bar below |
| Users | Search by handle; profile, linked providers, sessions (revoke), roles, Builder (grant/revoke), strikes with expiry, karma history, consent records |
| Communities | List with health stats; transfer ownership, add/remove mods, archive, remove community |
| News sources | Allowlist: name, feed URL, tier (A/B), licence note, topic, enabled, last fetch result; Test fetch button |
| Grievances and legal | Grievance inbox with timers (24 h acknowledge, 7 days resolve; 36 h, 3 h and 2 h removal types), with an Emergency hide button that works on phones, government or court orders, CERT-In incident log with the 6-hour timer |
| Controls | Viral mode on/off, pause sign-ups, AI thresholds per label, rubric prompt versions (with rollback), swear and slur word lists, announcement banner text, feature flags |

**Action bar (queue item)**

| Action | Effect | Notifies the member |
| --- | --- | --- |
| Approve | Clears holds and flags | If it was held: "Your post is live" |
| Fix flair / Mark Mature | Edits labels only | Yes, friendly note |
| Nudge | No strike | Yes, private note |
| Remove | Hides content, stub shown | Yes, with reason + appeal link |
| Issue next strike | Advances Track B. Strikes expire after 90 days without a new one. | Yes, with appeal link and timer when restricted |
| Lock thread | No new comments | Post author only |
| Track A ban or final Track B strike | Sessions deleted, KV ban flag, and linked-provider HMAC fingerprints stored. Track A requires confirmation within 24 hours. | Yes, with appeal link by email |
| Escalate | Moves to legal or CERT-In flow | No |

### Human enforcement tracks

**Track A** applies to confirmed CSAM, credible threats of violence, doxxing, malware, non-consensual intimate images, and impersonation. A human moderator removes the content and bans the account immediately. A moderator must record confirmation within 24 hours or the ban lifts automatically. Legal deadlines still apply. One appeal is allowed per decision and a different moderator or admin must review it.

> Your content was removed and your account was banned for a severe violation. The ban will lift if a moderator does not confirm it within 24 hours. You can sign in with a linked provider to appeal.

**Track B** advances from a warning to a 24-hour mute, a seven-day suspension, and a ban. Strikes expire after 90 days without a new one. Each step is appealable. A successful appeal removes that strike and restores any content removed by the decision.

| Step | What the member sees |
| --- | --- |
| Warning | A moderator issued a warning. You can appeal this decision. |
| 24-hour mute | Your account is read-only for 24 hours. You can appeal this decision. |
| Seven-day suspension | Your account is suspended for 7 days. You can read and appeal this decision. |
| Ban | Your account is banned after repeated strikes. You can sign in with a linked provider to appeal. |

After a ban, sign-in with a provider already linked to the account issues a 30-minute appeal-only session for that decision. The member can read the ban reason and evidence summary, submit one appeal, and see its status. The server denies all other pages and API operations for that credential. The appeal flow never creates accounts or links providers.

> A human will review this within 7 days.

> Your appeal was approved.

> Your appeal was reviewed and the decision was upheld.

### Public modlog (`/modlog`, `/c/:slug/modlog`)

A list of actions: date, action, rule broken, whether the AI flagged it first, and whether it was appealed and the outcome. Usernames and content are hidden by default; links go to the stub. Filter by action and month. A monthly summary card at the top: totals, AI flags overturned %, median time to act.

### Appeal page (`/appeal/:caseId`)

Shows what happened and why, a text box ("Explain the context", 1,000 characters), and an optional link. After sending: "A human will review this within 7 days." One appeal per action; the outcome arrives in the bell (and email for bans).

### Community mod tools (`/c/:slug/mod`)

Tabs: **Queue** (reports and AI rule flags for this community only) · **Rules** (edit, reorder; changes logged) · **Mods** (invite by handle, remove; owner only) · **Bans** (community bans with reason and optional expiry) · **Settings** (description, banner, allowed flairs, Mature, archive) · **Modlog**. Mod actions are limited to this community: remove from community, pin, lock, community ban. "Escalate to Cleed" sends an item to the admin queue.

## System pages and global states

Each system page uses the shell, a short heading, one plain sentence, and one way forward (no illustration). Never show raw errors or stack traces.

| State | When | What the person sees | Way forward |
| --- | --- | --- | --- |
| 404 Not found | Bad link, deleted or held content | "This page wandered off." | Home, Search |
| 403 No access | Mod/admin pages, private feedback, Mature for teens | "You don't have access to this." (teens: "This post isn't available on your account.") | Back |
| 401 Signed out | Member-only page | "Sign in to see this." | Sign in (returns here) |
| 429 Slow down | Rate limit hit | "You're going a bit fast. Try again in 30 seconds." with a countdown | Auto-retry when the countdown ends |
| 500 / 1102 Error | Unexpected failure or CPU limit | "Something broke on our side. It's been logged." + error ID | Retry, Status page |
| Daily limit reached | D1, Worker or AI free-tier limit hit | "Cleed has hit today's free limits. Reading still works; posting resumes at 05:30 IST." | Read-only mode |
| Viral mode | Admin switch or 70% of limits | Banner: "Cleed is very busy." Visitors see cached pages; sign-ups go to a queue with a position number. | Keep reading |
| Maintenance | Planned work | Full page with the expected end time | Status page |
| Read-only (cool-off) | Member in a 24 h / 7 d cool-off | Banner with timer; post/comment/vote buttons show a lock with a tooltip | Appeal link |
| Suspended / banned | Banned account signs in | Full page: reason category, date, appeal button, export-your-data link | Appeal, Export |
| Teen awaiting parent | Teen before consent | Banner + locked composer | Resend consent email |
| Offline | No connection | A slim bar: "You're offline. Your draft is saved." Buttons that need the network are disabled. | Reconnects automatically |
| Push permission denied | Member blocked notifications in the browser | In Settings: "Notifications are blocked in your browser" + steps for Chrome, Safari, Firefox | Use Telegram/Discord instead |
| Old browser | No support for features Cleed uses | A one-line banner: "Some features may not work in this browser." | Continue anyway |

**Loading rules**

- Server-rendered pages show content immediately; only actions show spinners.
- Client-loaded parts (bell, "new posts" pill, suggestions) use skeletons, never a full-page spinner.
- Any action taking more than 10 seconds shows "Still working…", and after 30 seconds an error with Retry.

## Notifications

Activity reaches members through 4 free channels: the in-site bell, Web Push, Telegram and Discord. Email is only for account, security and legal messages. Cleed has no passwords (sign-in is OAuth only), so there are no password-reset emails; a member locked out of one provider signs in with another linked one.

**Event × channel defaults (members change them in Settings › Notifications)**

| Event | Bell | Push | Telegram / Discord | Email |
| --- | --- | --- | --- | --- |
| Feedback on your build | ✓ | ✓ | ✓ if connected | — |
| Reply to your post or comment | ✓ | ✓ (bundled) | ✓ if connected | — |
| @mention | ✓ | ✓ | ✓ if connected | — |
| Your feedback marked Helpful | ✓ | — | — | — |
| Upvotes, new followers | ✓ (grouped) | — | — | — |
| Ship Friday result for your build | ✓ | ✓ | ✓ if connected | — |
| New devlog in a hub you follow | ✓ | — | — | — |
| Community: new post (if set to All) | ✓ | — | — | — |
| Mod action on your content, appeal result | ✓ | ✓ | — | Bans and suspensions only |
| Weekly "Best of Cleed" | ✓ | ✓ (Sunday 10:00 IST) | ✓ if connected | — |
| New sign-in from a new device | — | — | — | ✓ |
| Provider linked or unlinked | ✓ | — | — | ✓ |
| Parent consent request / outcome | — | — | — | ✓ (to the parent) |
| Data export ready | ✓ | — | — | ✓ |
| Account deletion scheduled / done | — | — | — | ✓ |
| Terms or Privacy changed | Banner | — | — | ✓ (rules reminder every 3 months too) |

With email down to a handful a day, one free provider is plenty: Resend (100/day) with Brevo as the fallback.

**Resend, with the dev outbox as fallback.** One function, `sendEmail(to, template, data)`, is the only way any code sends email. In production (`EMAIL_MODE=resend`) it sends a plain-text email through Resend from `noreply@cleed.fyi` and records it in `email_outbox` (recipient encrypted, provider `resend`, status `sent`, body not kept). If `RESEND_API_KEY` is missing or Resend refuses or times out (5 s), it writes the email to `email_outbox` as provider `dev_outbox` with the body and logs the template and recipient's domain. Recipients must be one plain address and subjects are flattened to one line (no header injection). Locally (`wrangler dev`) the dev outbox also prints the full message to the console.

**Web Push: how to build it**

1. Generate a VAPID key pair once; keep the private key as a Worker secret.
2. `/sw.js` does only two things: shows the notification on `push` (title, short body, icon, `tag` for grouping, URL in `data`) and opens or focuses that URL on `notificationclick`. No offline caching, so Cleed stays a normal website.
3. Ask permission only after a user action that makes it useful: the first post ("Want to know when someone gives feedback?") or the button in Settings. Never on first visit.
4. On permission, subscribe with `userVisibleOnly: true` and the VAPID public key, then `POST /api/push/subscribe`. Store one row per device.
5. Sending: an outbox table in D1. A scheduled GitHub Actions job (Cleed's 3 scheduled jobs all run in Actions: daily counter reset, ban-list sync, notification outbox; each calls an HMAC-signed Worker endpoint) (or `waitUntil` for urgent ones) bundles each member's pending items into at most 1 push per 10 minutes ("3 new replies on Weather CLI"). Quiet hours hold pushes until the morning.
6. Encrypt with `aes128gcm` and sign the VAPID JWT (ES256) using WebCrypto in the Worker, via a Web Push library that runs on Workers. The Node `web-push` package is fine inside GitHub Actions for the weekly digest.
7. A `404` or `410` from the push service → delete that subscription. `429` → retry later. Set TTL to 24 h.
8. iPhone: push only works after Add to Home Screen (iOS 16.4+). On iPhones, the prompt opens a sheet showing those steps.
9. Payloads carry no private content: "Asha replied to your post", not the reply text.

**Telegram (free, reliable)**

1. Create the bot with BotFather; store the token as a Worker secret.
2. Settings › Connections › Connect opens `t.me/<bot>?start=<one-time code>`.
3. The bot's webhook (`/api/telegram/webhook`, checked with Telegram's secret-token header) links the chat ID to the member.
4. Send with the Bot API `sendMessage`, same bundling and quiet hours as push. If the member blocks the bot, mark the connection inactive.

**Discord (simple version)**

The member pastes a webhook URL from their own server channel. Accept only `https://discord.com/api/webhooks/...`, send a test message, and store it encrypted. Remove it automatically after 3 failed sends.

## Key user flows

These 12 flows cross several screens. Test each one end to end before calling a phase done.

**1. Adult sign-up**

1. `/signin` → provider → OAuth (state + PKCE) → callback.
2. New provider ID → pending-identity cookie (no rows written) → `/onboarding/1`.
3. Step 1 passes with 14+ → create user (status `onboarding`), identity, consents and session in one batch → `/onboarding/2`.
4. Steps 2–5 → status `active` → first post page → notifications prompt.

**2. Teen sign-up**

1. Same as above until DOB shows 14–17 → parent email → status `awaiting_parent` (read-only).
2. Email to the parent with a single-use 7-day link → verification → Approve → status `active` + teen restrictions on; or Decline/expire → delete account and data.

**3. Link a second provider**

Settings › Sign-in methods › Link → OAuth → if that provider ID already belongs to another Cleed account, refuse with "That account is already a separate Cleed account" → otherwise add it, show it in the list, and email a security notice.

**4. Becoming a Builder**

- GitHub/GitLab: checks run automatically at sign-up and from `/verify-builder` (repo not a fork, not empty, pushed in the last 12 months).
- Behance, Dribbble, itch.io: Cleed shows a code like `cleed-7Q2K`; the member adds it to their bio and taps Check; Actions fetches the profile page; on success, remind them to remove the code.
- Personal site: add `<meta name="cleed-verify" content="…">`; the SSRF-safe fetcher checks it.
- Manual: submit 1 build to the queue; an admin approves or explains what's missing.

**5. Posting a build**

Editor › Build → checks (cooldown, flair, alt text) → saved and live → swear masking stored → `waitUntil` AI check → label rules applied (most posts: nothing happens) → if the author has given 2 helpful reviews, it enters the feedback queue → followers' bells.

**6. Feedback loop**

Reviewer opens Feedback → quick or full → submitted → author notified → author marks Helpful → reviewer gets karma + progress toward their own queue slot and Marks → build score recalculated.

**7. Ship Friday (weekly, IST)**

Friday 00:00 entries open (Builders who gave 2 helpful reviews that week, 1 build each) → Sunday 23:59 closes → Actions computes build scores, removing votes from accounts under 7 days old → Monday 10:00 results page, top 5 get a Mark, homepage feature, push and social posts.

**8. Report → action → appeal**

Report dialog → reason + note → weighted by reporter trust → queue (three distinct trusted spam reports can hold content for review. A trusted reporter has a prior report that led to a human removal or severe action that was never overturned. Verified malware, CSAM or doxxing can be hidden immediately) → human action with a reason → member notified with an appeal link → appeal reviewed by a different mod where possible → outcome logged.

**9. Create a community**

Eligibility check (opened to any member who can post on 16 Dec 2026, john: one new community a day, up to 3 owned, teens can't allow Mature) → `/c/new` form → preview → accept Moderator Agreement → created with the creator as owner → its rules added to the AI rubric for its posts.

**10. Turn on push**

Trigger (first post or Settings) → Cleed's own explainer sheet → browser prompt → subscribe → test notification → "You're all set". If denied → offer Telegram.

**11. Export data**

Settings › Your data → Request → Actions builds a ZIP in media storage (profile, posts, builds, feedback given and received, comments, settings, images) → bell + email with a link valid 7 days.

**12. Delete account**

Settings › Delete → offer export → type handle → status `deleting`, signed out everywhere, email confirmation → 14-day grace (signing in offers Cancel deletion) → wipe: posts and builds deleted, comments shown as "\[deleted\]", image references dropped, provider IDs fingerprinted only if banned.

## Permissions

The server checks every row of this table on every request; the UI only hides what the server already refuses. A member in cool-off or awaiting a parent is treated as Signed out for writes.

| Action | Signed out | Teen (approved) | Member | Builder | Community mod | Admin |
| --- | --- | --- | --- | --- | --- | --- |
| Read public posts, builds, news | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| See Mature posts | — | — | ✓ if enabled | ✓ if enabled | ✓ if enabled | ✓ |
| Turn off swear masking | — | — | ✓ | ✓ | ✓ | ✓ |
| Post, comment | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Post links (first 24 h) | — | — | after 24 h | after 24 h | ✓ | ✓ |
| Post builds (Show & Tell, Build) | — | Builder teens only | 1 to manual queue | ✓ | ✓ | ✓ |
| Upvote | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Downvote (not on builds) | — | 50+ karma | 50+ karma | 50+ karma | ✓ | ✓ |
| Downvote a newcomer's first 3 posts | — | — | — | — | — | — |
| Downvote an Ask post | — | with a reason | with a reason | with a reason | with a reason | with a reason |
| Give feedback | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Enter Ship Friday | — | Builder teens | — | ✓ with 2 helpful reviews that week | ✓ same rule | ✓ same rule |
| Join communities, follow, bookmark | — | ✓ | ✓ | ✓ | ✓ | ✓ |
| Create a community | — | ✓ no Mature communities; one a day, max 3 | one a day, max 3 | same | same | ✓ |
| Make a custom feedback form | — | Own builds | Own builds | Own builds | Own builds | Own builds |
| Answer a custom feedback form | ✓ with Turnstile | ✓ once | ✓ once | ✓ once | ✓ once | ✓ once |
| See a form's answers, write and share its report | — | Author | Author | Author | Author | Author |
| Remove posts, pin, lock, ban in a community | — | — | — | — | That community only | ✓ everywhere |
| See AI labels on a post | — | Own posts | Own posts | Own posts | Their community | ✓ |
| Site-wide actions (remove, warn, cool-off, ban) | — | — | — | — | — | ✓ |
| Grant Builder, change roles, edit controls | — | — | — | — | — | ✓ |
| Access `/admin` | — | — | — | — | — | ✓ + sign-in within 24 h |

**Downvote rules (from the Blueprint's newcomer lessons):** a member's first 3 posts can't be downvoted by anyone and show a "New here" badge. Downvoting an Ask post requires picking a reason: "Unclear question", "Already answered", "Not enough detail", "Off-topic"; it's stored in `votes.reason`. The server enforces both.

**Ownership rules:** only the author edits or deletes their content; collaborators can add devlogs to a shared hub but can't edit the build; admins can remove but never edit someone's words.

## Data model

One D1 database holds everything below; IDs are ULIDs (sortable by time) and every table has `created_at`. Columns marked *enc* are encrypted with a Worker secret. Add the listed indexes in the first migration.

| Table | Key columns | Indexes / notes |
| --- | --- | --- |
| `users` | id, handle, display\_name, avatar\_key, bio, city, links (JSON), birth\_ym (`YYYY-MM`), age\_band (`14-17`/`18+`), onboarding\_step, handle\_changed\_at, status (`onboarding`, `awaiting_parent`, `active`, `cooloff`, `banned`, `deleting`), role, is\_builder, builder\_method, karma, craft\_rank, theme, prefs (JSON), terms\_version, privacy\_version, human\_check (`passed`, `unverified`, null until the first post) | unique(handle); (status) |
| `identities` | user\_id, provider (`github`, `google`, `discord`, `gitlab`), provider\_user\_id, email *enc*, email\_verified, linked\_at | unique(provider, provider\_user\_id) |
| `sessions` | id (hashed), user\_id, device, ip\_city, last\_seen, expires\_at | (user\_id) |
| `consents` | id, user\_id, type (see Legal), version, action (`given`/`withdrawn`), method, ip\_hash, ua\_hash | append-only: withdrawing adds a new row; (user\_id, type, created\_at) |
| `parent_consent_requests` | id, teen\_user\_id, parent\_email *enc*, token\_hash, expires\_at, used\_at, outcome, method, verified\_at, resend\_count | unique(token\_hash); (teen\_user\_id) |
| `handle_history` | old\_handle, user\_id, released\_at | primary(old\_handle); redirects and reservation for 30 days |
| `posts` | id, author\_id, type (`post`, `discussion`, `devlog`, `build`), title, body, body\_masked, body\_html, body\_html\_masked, flair, community\_id, also\_main, hub\_id, is\_mature, ai\_assisted, feedback\_mode, status (`live`, `held`, `removed`, `deleted`), held\_reason (`builder_queue`, `human_check`), score, hot\_score, last\_activity\_at, comment\_count, edited\_at | (status, created\_at), (status, flair, created\_at), (status, hot\_score), (type, status, last\_activity\_at), (community\_id, created\_at), (author\_id, created\_at), (hub\_id) |
| `builds` | post\_id, name, one\_liner, cover\_key, build\_status, links (JSON), stack (JSON), build\_score, feedback\_private | (build\_score) |
| `collaborators` | build\_id, user\_id, confirmed | unique(build\_id, user\_id) |
| `hubs` | id, slug, owner\_id, name, description, archived | unique(slug) |
| `comments` | id, post\_id, parent\_id, author\_id, body, body\_masked, depth, status, score | (post\_id, created\_at) |
| `votes` | user\_id, target\_type, target\_id, target\_author\_id, value (+1/−1), weight, reason (Ask downvotes only) | unique(user\_id, target\_type, target\_id); (target\_author\_id, user\_id, created\_at) for the downvote limit |
| `feedback` | id, build\_id, reviewer\_id, idea, design, execution, usefulness, would\_use, works, change, is\_full, helpful\_at, author\_reply | unique(build\_id, reviewer\_id) |
| `follows` | follower\_id, followee\_type (user/hub/community), followee\_id | (follower\_id), (followee\_type, followee\_id) |
| `communities` | id, slug, name, one\_liner, description, banner (JSON), owner\_id, allow\_mature, allowed\_flairs (JSON), archived | unique(slug) |
| `community_members`, `community_mods`, `community_rules`, `community_bans` | community\_id + user\_id (+ position, title, text / reason, expires\_at) | (community\_id) |
| `marks` | user\_id, mark, earned\_at | unique(user\_id, mark) |
| `ship_friday` | week, build\_id, final\_score, rank | (week, rank) |
| `media` | sha256, r2\_key, uploader\_id, ai\_generated, ref\_count, width, height, thumbhash | primary(sha256); (uploader\_id) |
| `news_sources` | id, name, url, tier, licence, topic, enabled, last\_fetch\_status | — |
| `news_items` | id, source\_id, url\_hash, title, excerpt, ai\_brief, body (Tier A only), topics (JSON), published\_at, discussion\_count | unique(url\_hash); (published\_at) |
| `interests` | user\_id, topic, weight | primary(user\_id, topic) |
| `notifications` | id, user\_id, type, actor\_id, target, grouped\_count, read\_at | (user\_id, created\_at); deleted after 30 days |
| `notify_outbox` | user\_id, channel, payload, send\_after, attempts | (send\_after) |
| `email_outbox` | id, user\_id (nullable), to\_email *enc*, template, subject, body, provider (`resend`, or `dev_outbox` when Resend is unavailable; `brevo` reserved), status, sent\_at | (created\_at); account, security and legal emails only |
| `push_subscriptions` | user\_id, endpoint, p256dh, auth, ua, last\_ok | unique(endpoint) |
| `connections` | user\_id, kind (`telegram`, `discord`), chat\_id / webhook *enc*, active | (user\_id) |
| `reports` | id, reporter\_id, target, reason, note, weight, status | (status, created\_at) |
| `ai_labels` | target, model, labels (JSON), confidence, reason, overturned | (target) |
| `moderation_actions` | id, actor\_id, target, action, rule, reason, ai\_flagged, appeal\_status | append-only; (created\_at) |
| `appeals` | id, action\_id, user\_id, text, status, decided\_by | (status) |
| `strikes` | user\_id, action\_id, expires\_at | (user\_id, expires\_at) |
| `ban_fingerprints` | hmac, kind, created\_at | primary(hmac) |
| `grievances` | id, type, complainant\_email *enc*, received\_at, ack\_at, resolved\_at, deadline | (deadline) |
| `discover_listings` | post\_id, author\_id, tagline, description, logo\_key, repo\_url, live\_url, upvotes, removed, listed\_at, ai\_score (1–10 or null), ai\_reason | (removed, listed\_at); (removed, upvotes, listed\_at); (author\_id, listed\_at) |
| `discover_top_holders` | board (`all` or `week:YYYY-Www`), post\_id, since | primary(board, post\_id) |
| `discover_badges` | post\_id, board, earned\_at | primary(post\_id, board) |
| `feedback_forms` | id, slug, build\_id, owner\_id, title, intro, questions (JSON), status (`open`/`closed`), response\_count, updated\_at | unique(slug); (owner\_id, created\_at); (build\_id) |
| `feedback_responses` | id, form\_id, user\_id (members only), answers (JSON) | (form\_id, id); unique(form\_id, user\_id) where user\_id is set; (user\_id, created\_at, id) |
| `feedback_reports` | form\_id, body (JSON), response\_count, model, share\_token | primary(form\_id); unique(share\_token) |
| `counters` | key (e.g. `ai_neurons:2027-03-01`), value | daily usage tracking |
| `bookmarks`, `bookmark_folders`, `blocks`, `mutes`, `muted_words` | user\_id + target / name | (user\_id) |

Full-text search: an FTS5 table over posts (title, body\_masked), builds (name, one\_liner), users (handle, display\_name) and news (title, excerpt).

## API

All endpoints live under `/api` except the Auth row, return JSON, and use the session cookie plus a CSRF token on writes. Errors return `{error: {code, message}}` with the right HTTP status. Every write is rate-limited per user and per IP.

| Area | Endpoints |
| --- | --- |
| Auth (at the site root, not under `/api`) | `GET /auth/:provider/start`, `GET /auth/:provider/callback`, `POST /auth/signout`, `POST /auth/signout-all`. `:provider` is one of `github`, `google`, `discord`, `gitlab`. The callback URLs registered with each provider are `https://cleed.fyi/auth/<provider>/callback` (the old workers.dev callbacks stay registered). |
| Onboarding | `POST /onboarding/:step`, `GET /handles/check?h=` |
| Consent | `POST /consent/request`, `POST /consent/resend`, `GET /consent/:token`, `POST /consent/:token/approve`, `POST /consent/:token/decline` |
| Me | `GET /me`, `PATCH /me/profile`, `PATCH /me/prefs`, `GET/PUT /me/interests`, `GET/DELETE /me/sessions/:id`, `POST /me/identities/:provider/link`, `DELETE /me/identities/:id`, `POST /me/export`, `POST /me/delete`, `POST /me/delete/cancel` |
| Builder | `GET /builder/status`, `POST /builder/check/:method`, `POST /builder/manual` |
| Posts | `GET /feed?tab=&flair=&cursor=`, `POST /posts`, `GET/PATCH/DELETE /posts/:id`, `POST /posts/:id/vote`, `POST /posts/:id/bookmark`, `POST /posts/:id/hide` |
| Builds and hubs | `POST /builds`, `PATCH /builds/:id`, `POST /builds/:id/collaborators`, `POST /builds/:id/collaborators/confirm`, `POST /hubs`, `PATCH /hubs/:id`, `POST /import/github` |
| Feedback | `GET /builds/:id/feedback?sort=&cursor=`, `POST /builds/:id/feedback`, `PATCH /feedback/:id`, `POST /feedback/:id/helpful`, `POST /feedback/:id/reply` |
| Discover builds | `GET /discover?period=&cursor=`, `POST /discover` (422 `listing_needs_fixes` with `error.issues`), `DELETE /discover/:id`, `PUT /discover/:id/upvote`, `POST /jobs/discover-top` (cleed-cron, HMAC) |
| Custom feedback forms | `GET/POST /forms`, `GET/PATCH/DELETE /forms/:id`, `DELETE /forms/:id/responses/:rid`, `POST /forms/:id/report`, `PUT /forms/:id/report/share`, `GET /f/:slug`, `POST /f/:slug/responses`, `GET /r/:token`. Errors may name the question at fault in `error.field`. |
| Comments | `GET /posts/:id/comments?sort=&cursor=`, `POST /posts/:id/comments`, `PATCH/DELETE /comments/:id`, `POST /comments/:id/vote` |
| Social | `POST/DELETE /follow`, `POST/DELETE /block/:userId`, `POST/DELETE /mute/:userId`, `PUT /me/muted-words` |
| Communities | `GET /communities`, `POST /communities`, `GET/PATCH /communities/:slug`, `POST /communities/:slug/join`, `POST /communities/:slug/leave`, `GET/PUT /communities/:slug/rules`, `POST /communities/:slug/mods`, `POST /communities/:slug/bans`, `POST /communities/:slug/actions` |
| News | `GET /news?tab=&topic=&cursor=`, `GET /news/:id`, `POST /news/:id/less-like-this`, `POST /ingest` (Actions only, HMAC) |
| Search | `GET /search?q=&type=&cursor=`, `GET /search/suggest?q=` |
| Notifications | `GET /notifications?tab=&cursor=`, `POST /notifications/read`, `GET/PUT /me/notify-settings`, `POST /push/subscribe`, `DELETE /push/subscribe`, `POST /push/test`, `POST /telegram/webhook` (Telegram only), `POST /me/connections/telegram`, `PUT /me/connections/discord` |
| Media | `POST /upload` (auth, ≤ 200 KB, magic bytes, returns key + ThumbHash). Behind the `UPLOADS_ENABLED` flag: while it is `false` the endpoint answers 503 `uploads_disabled` and every upload control is hidden. |
| Reports and appeals | `POST /reports`, `POST /appeals`, `GET /appeals/:id` |
| Moderation (admin) | `GET /admin/queue`, `GET /admin/items/:id`, `POST /admin/actions`, `GET/PATCH /admin/users/:id`, `GET/PATCH /admin/controls`, `GET/POST /admin/news-sources`, `GET/PATCH /admin/grievances/:id`, `GET /admin/metrics` |
| Public | `GET /modlog?cursor=`, `GET /ship-friday/:week`, `GET /stack/:tag` |

**Pagination:** every list uses keyset cursors (`?cursor=` from the last item), 25 items per page, never OFFSET.

## Microcopy

**Microcopy rules**

- Talk like a friendly builder: short, plain, warm, a little dry. No corporate words ("leverage", "utilize"), no hype, no exclamation marks except in celebrations.
- Buttons say what happens: "Post build", "Give feedback", "Delete post", never "Submit" or "OK".
- Errors say what happened and what to do: "That image is over 200 KB after compression. Try a smaller one."
- Moderation messages never shame: "Your post was moved to review because it looked like spam. A human will check it within 24 h."
- Never mention a member's age; say "on your account" instead.
- Times: relative under 7 days ("3h", "2d"), then dates ("12 Mar"); full date and time on hover. Indian number formatting for counts (1,00,000) is optional; pick one and use it everywhere.
- Sentence case everywhere, including buttons and headings.

**Illustrations:** the scene illustrations were removed in the 16 Dec 2026 redesign; empty, error and system states are text with one action. Still in use: the 8 Mark stamps (one icon each: first boat, five boats, ten boats, star, quill, lantern, tree, seed), the 6 profile cover motifs (leaf, spiral, sun, wave, comb, seed pod), drawn faintly in a single muted tone, and the community motif choice.

## Edge cases and QA checklist

**Edge cases that are easy to miss**

- [ ] Two tabs open: voting or posting in one updates the other on next action without double-counting.
- [ ] Double-tap on Post or Vote sends one request (idempotency key per action).
- [ ] A post deleted while someone is writing a comment: show "This post was deleted" and keep their text copyable.
- [ ] Editing a post after feedback was given: feedback stays, shows "Given on an earlier version".
- [ ] A collaborator leaves or is banned: the build stays; their name shows as "\[former collaborator\]".
- [ ] Handle change: mentions in old posts still resolve; old profile URL redirects for 30 days.
- [ ] Very long words, URLs, emoji-only posts, right-to-left text and Malayalam/Hindi script render without breaking layout.
- [ ] Markdown with a 5,000-line code block: collapsed after 30 lines with "Show all".
- [ ] Image upload: HEIC from iPhone, a 12 MB photo, a GIF (first frame only), a fake image file, no network mid-upload.
- [ ] Time zones: all stored in UTC, shown in the viewer's zone; Ship Friday and quiet hours run on IST.
- [ ] A teen turns 18: the age band updates on the next sign-in after their birthday (store the birth month and year only), and adult options appear.
- [ ] Account deleted mid-thread: replies stay under "\[deleted\]".
- [ ] Community archived with a pending report: still reachable from the admin queue.
- [ ] AI unavailable for hours: posts stay live; the backlog re-checks oldest first within the daily budget.
- [ ] Push subscription from a browser that's later uninstalled: removed on the first 410.
- [ ] The last admin can't remove their own admin role.

**Accessibility**

- [ ] Every image has alt text (required in the editor); decorative illustrations have empty alt.
- [ ] All controls reachable and usable by keyboard; skip-to-content link; logical focus order; focus returns to the trigger when a dialog closes.
- [ ] AA contrast, including chips and disabled states.
- [ ] Live regions announce toasts and "new posts"; votes announce the new count.
- [ ] Respects `prefers-reduced-motion`; text resizes to 200% without loss.

**Performance (cheap phones on slow networks)**

- [ ] First load under 150 KB of JS (compressed) on feed and post pages; LCP under 2.5 s on throttled 4G.
- [ ] Two subset font files, `font-display: swap`; the grain overlay is one tiny tiled image.
- [ ] Images lazy-loaded with ThumbHash placeholders and explicit width and height (no layout shift).
- [ ] Every new query logs `rows_read` in dev; anything over 1,000 rows per request gets an index.

**SEO and sharing**

- [ ] Server-rendered titles, descriptions, canonical URLs and OG images on every public page.
- [ ] `sitemap.xml` (posts, builds, profiles, hubs, communities, news), `robots.txt`, JSON-LD on profiles and builds.
- [ ] `noindex` on teen profiles, held/removed content, search results and settings.

**Analytics events (counted in D1, no personal tracking; none for under-18s beyond totals; no analytics script of any kind, Cloudflare Web Analytics included)**

`signup_started`, `signup_completed`, `onboarding_step_n`, `first_post`, `build_posted`, `feedback_given`, `feedback_received_first`, `helpful_marked`, `push_enabled`, `telegram_connected`, `community_joined`, `news_discuss_clicked`, `returned_day_7`.

**Security (repeat of the Blueprint checklist, per release)**

- [ ] Run the Blueprint's Security checklist before every deploy that touches auth, uploads, Markdown, SQL or secrets.

## Legal: consent checkpoints, policies and takedowns

Every consent Cleed collects must be a separate, unticked choice the person actively makes, with a plain-language notice next to it. Withdrawing must be as easy as giving it. Never bundle optional uses with the required ones, and never pre-tick a box. Not legal advice: have a lawyer review the final wording.

### Where each checkbox or confirmation appears

| # | Where | What the person sees | Required? | Stored as (`consents.type`) |
| --- | --- | --- | --- | --- |
| 1 | Onboarding step 1 | ☐ "I agree to the Terms of Service (v1.0)" with a link and a 5-line plain summary | Required | `terms` + version |
| 2 | Onboarding step 1 | **Consent notice** box listing each piece of data and why (provider ID, email, handle, avatar, birth month/year, content, votes, interests, optional work and education history, security logs; to run your account, show your posts, keep Cleed safe), how to withdraw, your rights and how to complain to the Data Protection Board. ☐ "I consent to Cleed using this data for these purposes" | Required (only the data needed to run the account) | `privacy_core` + notice version |
| 3 | Onboarding step 1 | Date of birth with ☐ "This is my real date of birth" | Required | `age_declaration` |
| 4 | Onboarding step 2 | ☐ "Learn from what I read to tune my News" (adults only) | Optional, off | `personalisation` |
| 5 | Onboarding step 2 | ☐ "Show Mature posts (blurred, tap to reveal)" (adults only) | Optional, off | `mature_content` |
| 6 | Parent consent page | ☐ "I am the parent or lawful guardian of @handle" ☐ "I consent to Cleed processing my child's data as described above", then Rule 10 verification | Both required | `parent_consent` + method |
| 7 | First post (one-time dialog) | "You own what you post. Posting gives Cleed a licence to show it on Cleed. Don't post others' work without permission, private info about anyone, or anything illegal." Button: **I understand** | Required once | `content_ack` |
| 8 | Image upload (every image) | Line under the uploader: "Only upload images you have the right to share." Toggle: **AI-generated or AI-edited** (shows a prominent "AI-generated" label on the image) | Toggle required to answer if the image shows a real-looking person | stored on `media` |
| 9 | Builder verification | "Cleed will read your public profile page once to find the code." Button: **Check now** | Required for that method | `builder_fetch` |
| 10 | Connect Telegram / Discord | "Notifications will pass through Telegram/Discord, which have their own privacy policies." Button: **Connect** | Required for that channel | `connection_telegram` / `connection_discord` |
| 11 | Web Push | Cleed's explainer sheet, then the browser's own prompt | Browser decides | `push` per device |
| 12 | Create community / accept a mod invite | ☐ "I accept the Moderator Agreement (v1.0)" | Required | `moderator_agreement` |
| 13 | Copyright notice form | Owner details, the work, the infringing URL, proof of ownership, why it isn't fair dealing. ☐ "The information is accurate" ☐ "I'm the owner or authorised to act" ☐ "I'll file a suit and send the court order within 21 days" | All required | `grievances` row |
| 14 | Grievance form | Name, email, category, URL, description. ☐ "This complaint is accurate to the best of my knowledge" | Required | `grievances` row |
| 15 | Terms or Privacy materially changed | Blocking dialog on next visit: what changed in 3–5 bullets, link to the full diff. **Accept**, or **Export my data** / **Delete account** | Required to keep posting (reading still works) | new `terms` / `privacy_core` version |
| 16 | Export data / delete account | Re-sign-in with a linked provider, then the confirm step | Required | `moderation`-style audit row |

**Consent records:** one row per consent with `user_id`, `type`, `version`, `given_at`, `withdrawn_at`, `method`, hashed IP and user agent. Settings › Your data lists every consent with a **Withdraw** button next to each optional one. Withdrawing the required consent means deleting the account, and the page says so plainly.

**Always-visible notices (no checkbox):** the editor footer says "Posts are checked by AI for safety; people make the final call. Learn more". The news reader shows the source, the licence and "AI summaries can be wrong; read the original". The footer says "Essential cookies only".

### All policy pages (18)

Each is a versioned Markdown file in the repo (`/legal/*.md`) with a version, effective date and changelog, rendered at `/legal/:page`, with a "What changed" diff page.

| Page | Key contents |
| --- | --- |
| Terms of Service | Eligibility (14+, parental consent under 18, true age); account security; members own content and grant a non-exclusive, royalty-free licence to display it on Cleed; members promise they have the rights to what they post; prohibited content (the IT Rules list, including unlawful AI-generated media); Cleed is an intermediary and doesn't edit posts; right to remove content and close accounts; disclaimers ("as is", free service); limitation of liability; members indemnify Cleed for their own content; third-party services (GitHub, Google, Telegram, etc.); Indian law, Thiruvananthapuram courts; notice before changes; contact |
| Privacy Notice | The itemised data list, purposes, legal basis (consent or legitimate use), who processes it (Cloudflare, the email provider once one is connected (Resend), Telegram if connected), retention periods, rights (access, correct, erase, nominate, grievance), how to withdraw, Data Protection Board complaint route, no sale, no ads, no AI training |
| Community Guidelines | Global rules, speech policy, Mature rules, self-promo rule, examples of fine vs not fine |
| Moderation and AI Transparency | What the AI checks, which models, that it never bans, labels and their meaning, the strike ladder, appeals, modlog, the monthly transparency report |
| AI-generated Content | How members must label AI images and video, what's banned (deepfakes of real people without consent, sexual SGI), how Cleed labels and removes |
| Teen Safety and Parental Consent | Read-without-account, consent flow, what's off for teens, how parents withdraw or request deletion |
| Copyright and Takedown | How to send a notice (all Rule 75 details), the 36-hour review and 21-day hold, restoring content if no court order arrives, counter-notices, repeat-infringer policy |
| Grievance Redressal | Grievance Officer's name, email and postal address; deadlines; how to escalate to the Grievance Appellate Committee within 30 days |
| Government and Law-enforcement Requests | What Cleed needs to act, what it discloses, and that it publishes counts in the transparency report |
| Data Retention | What's kept and for how long: content until deleted, deleted accounts wiped after 14 days, security logs 180 days, removed-content records 180 days, consent records for as long as the law requires |
| Security and Vulnerability Disclosure | `/.well-known/security.txt`, how to report bugs, a promise not to take action against good-faith researchers |
| Moderator Agreement | What community mods may do, conduct rules, no selling access, Cleed's final say, removal of mods |
| Brand and Open Source | AGPL-3.0 code licence; the cleed. name and logo are not covered, so forks must rebrand |
| Disclaimer | Builds and links are members' own; news summaries and AI labels may be wrong; no professional advice |
| Cookies | Essential session and CSRF cookies only; no trackers |
| Accessibility Statement | WCAG 2.2 AA target, known gaps, how to report a barrier |
| Promises | Never sell data, never train AI on member content, export anytime, 90-day shutdown notice |
| Transparency Report (monthly) | Actions taken, AI flags overturned, takedown and government requests received and acted on |

### Takedown deadlines (IT Rules 2021, as amended from 20 Feb 2026)

| Situation | Deadline | Who handles it |
| --- | --- | --- |
| Court order or government notice | **3 hours** | Admin on call |
| Non-consensual intimate images, nudity, impersonation, deepfake nudity | **2 hours** from the complaint | Admin on call |
| Complaint asking to remove prohibited content | 36 hours | Admin |
| Copyright notice (Rule 75) | Review within 36 hours; hold 21 days pending a court order | Admin |
| Any other grievance | Acknowledge in 24 h, resolve within 7 days | Admin |
| Information request from authorities | 72 hours | Admin + legal advice |
| Remind members of rules and consequences | At least every 3 months (in-site banner; email for anyone inactive) | Automated |

**Emergency takedown runbook (because 2–3 hours is tight for one person)**

1. Grievance and legal-order categories ping your phone instantly via Telegram and push, with an escalating repeat every 15 minutes until acknowledged.
2. A one-tap **Emergency hide** button in the mobile admin queue hides content site-wide immediately; the full review happens after.
3. A second trusted admin covers when you can't (exams, travel, sleep). Keep an on-call calendar.
4. Log every step with timestamps in `grievances` so you can prove you met the deadline.
5. If Cleed ever becomes a significant social media intermediary (very large user counts), stricter rules apply; get a lawyer well before that.
