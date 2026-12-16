# Last-minute add-ons

Feature requests made during the Phase 5–7 build session (13 Dec 2026), on top of the phase prompts and the direct-messages brief. Each item lists what it covers and its current state. All items were built in one add-ons PR after the direct-messages PR (13 Dec 2026), as requested.

## 1. Chat icon in the top bar

A separate chat icon next to the notifications bell, with an unread badge, linking to Messages.

State: built as part of the direct-messages PR.

## 2. Broader, global interests

More interest topics, worded globally rather than for one country or region, and members can pick more of them.

State: built. `src/lib/shared/interests.ts` now holds 44 global topics in four groups (Build, Deep tech, Industry, Craft and career); the original 11 ids are kept so saved choices still work, and "India tech" is one regional option among others. Members pick up to 20. The News brief prompt builds its topic list from the same file.

## 3. Reposting and quote posts

Members can repost posts, builds and news items to their followers, and repost with their own comment so people can talk about it.

State: built. A plain repost is a hidden post row (`repost = 1`) that shows the original in followers' Following feed with "X reposted"; it never appears in Latest, Top or communities. A quote post is a normal post with `quote_of`, so its comment goes through the usual moderation; it embeds the original (hidden when the author is muted, blocked or the post is Mature for the viewer). News items can be reposted too, and "Discuss" still starts a discussion. Authors get a "repost" notification. Private-community posts can't be reposted or quoted.

## 4. Private communities

Communities can be private: invite-only to join, hidden from the `/c` directory and from search, with content visible only to members.

State: built. Owners choose Private when creating a community or later in Mod tools › Settings. Private communities are left out of the directory, search, profiles and the main feeds, and their posts stay community-only. Outsiders get "not found". Mods make invite links (7 days, up to 100 uses, stored as a hash) and can stop all links; `/c/invite/<token>` shows a preview and a Join button. Reports and the modlog work as for public communities.

## 5. Community owners as moderators

The creator of a community is its owner and moderator, and can appoint or remove other moderators for their own community.

State: already built. Creating a community makes the creator an owner-moderator (`src/lib/server/content/communities.ts`), and owners add or remove other moderators from Mod tools (`src/lib/server/moderation/community.ts`). Owners can't remove other owners.

## 6. Community group chats

Group chats inside a community:

- A community-wide chat that members are invited to join, with a notification or prompt for existing and new members.
- Smaller groups where the creator picks the members, adds others, and gives some of them moderator permissions.
- Private groups that only invited members see.
- The usual group features: names, member list, admins, leave, mute, report and block.

State: built (`src/lib/server/dm/groups.ts`). Groups reuse the direct-message tables and live delivery. Community owners and mods start community groups, either open to every member (listed on the community page with a Join button, which is the join prompt) or private. Anyone can start a private group from Messages › New group. Owners and mods invite people (they join from Requests), remove members and rename the group; only the owner makes or unmakes mods; when the owner leaves, the longest-serving mod (or member) takes over. Up to 250 people per group. Groups never mix ages: a group started by an under-18 is a teen group (teen chat rules and safety checks, and teens can only add people who follow them); a group started by an adult holds only adults. New members see messages from when they joined.

## 7. Chat storage limits

After 1 month, chat media is deleted automatically and older chat history is compacted so it stays within the D1 free-plan limits.

State: built (`src/lib/server/dm/storage.ts`). Chat uploads are stored with scope `dm` (`/api/upload?purpose=dm`) and can't be reused on public pages. The daily job removes them from messages after 30 days (the chat shows "Photo expired" with the alt text) and deletes the R2 file once no newer message uses it; GIFs from the Cleed GIF set stay. Every 15 minutes a job packs the oldest run of 90-day-old messages of one conversation into a gzip-compressed, encrypted block of up to 100 messages (`dm_archives`), deleting the original rows. Archived messages still load in order when scrolling back, read-only.

## 8. GIFs and photos in comments

Comments can include a photo or a GIF.

State: built, behind `UPLOADS_ENABLED`. A comment can carry one photo (alt text required) or one GIF, and the text may be empty when media is attached. GIFs come from the Cleed GIF set, which admins curate at Admin › GIFs, or from the member's own upload: `/api/upload?kind=gif` accepts GIF files (magic bytes checked, still 200 KB at most). GIF search also uses GIPHY when `GIPHY_API_KEY` is set (requested in chat on 13 Dec 2026; Tenor isn't an option because Google closed its API in 2026). Search runs on the server, so the browser only loads GIF images from media.giphy.com, which the CSP `img-src` allows for that alone. Under-18 authors get G-rated GIFs only; adults up to PG-13. The rating is checked again when a GIF is posted. GIPHY works without R2.

## 9. GIFs in chat

Direct messages (and later group chats) can include GIFs.

State: built, behind `UPLOADS_ENABLED`. Every chat has a GIF button. In chats and groups with under-18s, GIFs come from GIPHY rated G or from the Cleed GIF set, never from uploads; adult chats get GIPHY up to PG-13 and can also send their own uploaded GIFs.

## 10. Build discovery

A new page where members list builds they have already posted on Cleed, in the style of a launch directory:

- A listing with a name, a tagline, a description, links to the repo and the live site, and a small logo.
- Upvotes and leaderboards (for example today, this week, this month, all time).
- Clicking a listing opens the build.
- Logo uploads are tiny, with a fixed square size and ratio.

State: built at `/discover` (linked in the main navigation as "Discover builds"). Builders list their own live builds with a tagline (80 characters), description (500), repo and live links (https only) and an optional square logo: the browser crops and resizes it to 256 × 256 and keeps it under 200 KB (the server accepts squares of 64–512 px). Leaderboards: Today, This week, This month (India time), All time, and New. One upvote per member, not on your own build, and only from accounts at least 7 days old. Up to 3 new listings per member per day. Builds in private communities can't be listed; admins can take listings down. Clicking a listing opens the build page. The requested 1 MB logo limit stays at the 200 KB upload cap.

Update (16 Dec 2026): Discover builds is also the product leaderboard: a prompt after publishing a build, an AI check of the listing form with an AI estimate, and top-4 README badges. See `docs/build-spec.md` › Discover builds.

## 11. "AI slop" marking

Members can mark a build or post as "AI slop". The label becomes visible to others only after 15 members have marked it.

- For builds and posts by under-18 members, "AI slop" isn't available. The option is instead "Used AI, needs improvement", and hovering the label explains that the builder is under 18 and asks people to be kind.

State: built. "Mark as AI slop" is in each post's menu: one mark per member, can be undone, not on your own posts, and only from accounts at least 7 days old. The label shows on the post and its card once 15 members have marked it. For authors under 18 the option and the label read "Used AI, needs improvement", and hovering the label explains that the builder is under 18 and asks people to be kind. Marks never hide, rank down or remove anything.
