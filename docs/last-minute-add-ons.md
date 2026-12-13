# Last-minute add-ons

Feature requests made during the Phase 5–7 build session (13 Dec 2026), on top of the phase prompts and the direct-messages brief. Each item lists what it covers and its current state. Items marked "planned" are not built yet. Each one gets its own PR, after the direct-messages PR.

## 1. Chat icon in the top bar

A separate chat icon next to the notifications bell, with an unread badge, linking to Messages.

State: built as part of the direct-messages PR.

## 2. Broader, global interests

More interest topics, worded globally rather than for one country or region, and members can pick more of them.

Current list (`src/lib/shared/interests.ts`): AI, Web, Mobile, Security, Open source, Design, Game dev, Hardware, Research, Startups, India tech.

Planned: add global topics (for example Cloud and DevOps, Data science, Programming languages, Robotics, Space, Climate tech, Fintech, Blockchain, AR/VR, Productivity tools, Careers, Education, Gadgets), make "India tech" one regional option among others rather than a default, and keep News's topic tagging in step with the new list.

## 3. Reposting and quote posts

Members can repost posts, builds and news items to their followers, and repost with their own comment so people can talk about it.

State: planned. Needs a spec addition (repost and quote-repost cards, counts, notifications, how reposts rank in feeds, and moderation of the added comment).

## 4. Private communities

Communities can be private: invite-only to join, hidden from the `/c` directory and from search, with content visible only to members.

State: planned. Needs a spec addition (invite links, join requests, what non-members see, how reports and the modlog work for private content).

## 5. Community owners as moderators

The creator of a community is its owner and moderator, and can appoint or remove other moderators for their own community.

State: already built. Creating a community makes the creator an owner-moderator (`src/lib/server/content/communities.ts`), and owners add or remove other moderators from Mod tools (`src/lib/server/moderation/community.ts`). Owners can't remove other owners.

## 6. Community group chats

Group chats inside a community:

- A community-wide chat that members are invited to join, with a notification or prompt for existing and new members.
- Smaller groups where the creator picks the members, adds others, and gives some of them moderator permissions.
- Private groups that only invited members see.
- The usual group features: names, member list, admins, leave, mute, report and block.

State: planned, after direct messages, reusing the same storage and live-delivery design. Teen rules still apply: teens can only be in groups with people the DM rules allow.

## 7. Chat storage limits

After 1 month, chat media is deleted automatically and older chat history is compacted so it stays within the D1 free-plan limits.

State: planned for direct messages and group chats. The direct-messages PR already deletes messages 30 days after both people delete them, and reported messages follow the legal retention rules. Photos are still off (`UPLOADS_ENABLED`). Auto-deleting media after 30 days and compacting old history (for example, merging old messages into compressed blocks per conversation) come in a follow-up PR.
