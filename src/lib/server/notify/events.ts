// Notification events and their default channels (build-spec › Notifications, event × channel).
export const CHANNELS = ['bell', 'push', 'telegram', 'discord'] as const;
export type Channel = (typeof CHANNELS)[number];

export const EVENTS = {
	feedback: { bell: true, push: true, chat: true, tab: 'feedback', group: false },
	reply: { bell: true, push: true, chat: true, tab: 'replies', group: true },
	mention: { bell: true, push: true, chat: true, tab: 'mentions', group: false },
	helpful: { bell: true, push: false, chat: false, tab: 'feedback', group: false },
	upvote: { bell: true, push: false, chat: false, tab: 'all', group: true },
	follow: { bell: true, push: false, chat: false, tab: 'all', group: true },
	repost: { bell: true, push: false, chat: false, tab: 'all', group: true },
	new_build: { bell: true, push: false, chat: false, tab: 'all', group: false },
	ship_friday: { bell: true, push: true, chat: true, tab: 'all', group: false },
	discover_top: { bell: true, push: true, chat: false, tab: 'all', group: false },
	hub_devlog: { bell: true, push: false, chat: false, tab: 'all', group: false },
	community_post: { bell: true, push: false, chat: false, tab: 'all', group: false },
	mod_action: { bell: true, push: true, chat: false, tab: 'mod', group: false },
	// Moderators only: new reports to review (the emergency runbook pings phones via push and Telegram).
	mod_report: { bell: true, push: true, chat: true, tab: 'mod', group: true },
	legal_alert: { bell: true, push: true, chat: true, tab: 'mod', group: false },
	// The founder only: an admin session started (security alert, always on, never on Discord).
	admin_signin: { bell: false, push: true, chat: true, tab: 'mod', group: false },
	digest: { bell: true, push: true, chat: true, tab: 'all', group: false },
	provider_linked: { bell: true, push: false, chat: false, tab: 'all', group: false },
	provider_unlinked: { bell: true, push: false, chat: false, tab: 'all', group: false },
	export_ready: { bell: true, push: false, chat: false, tab: 'all', group: false },
	collab_invite: { bell: true, push: false, chat: false, tab: 'all', group: false },
	release_draft: { bell: true, push: false, chat: false, tab: 'all', group: false },
	builder_status: { bell: true, push: false, chat: false, tab: 'all', group: false },
	// Direct messages: the chat icon's badge is the in-site signal, so no bell rows.
	dm: { bell: false, push: true, chat: true, tab: 'all', group: true },
	dm_request: { bell: false, push: true, chat: false, tab: 'all', group: false },
	trusted: { bell: true, push: true, chat: false, tab: 'all', group: false }
} as const satisfies Record<
	string,
	{ bell: boolean; push: boolean; chat: boolean; tab: string; group: boolean }
>;

export type EventType = keyof typeof EVENTS;
export const NOTIFICATION_TABS = ['all', 'feedback', 'replies', 'mentions', 'mod'] as const;
export type NotificationTab = (typeof NOTIFICATION_TABS)[number];

/** Events a member can switch per channel in Settings › Notifications, in display order. */
export const SETTINGS_EVENTS: {
	type: EventType;
	label: string;
	channels: Channel[];
	moderatorsOnly?: boolean;
}[] = [
	{
		type: 'feedback',
		label: 'Feedback on your build',
		channels: ['bell', 'push', 'telegram', 'discord']
	},
	{
		type: 'reply',
		label: 'Replies to your posts and comments',
		channels: ['bell', 'push', 'telegram', 'discord']
	},
	{ type: 'mention', label: '@mentions', channels: ['bell', 'push', 'telegram', 'discord'] },
	{ type: 'helpful', label: 'Your feedback marked Helpful', channels: ['bell'] },
	{ type: 'upvote', label: 'Upvotes', channels: ['bell'] },
	{ type: 'follow', label: 'New followers', channels: ['bell'] },
	{ type: 'repost', label: 'Reposts and quotes of your posts', channels: ['bell'] },
	{
		type: 'ship_friday',
		label: 'Ship Friday results for your build',
		channels: ['bell', 'push', 'telegram', 'discord']
	},
	{
		type: 'discover_top',
		label: 'Top 4 badges on Discover builds',
		channels: ['bell', 'push', 'telegram', 'discord']
	},
	{ type: 'hub_devlog', label: 'New devlogs in hubs you follow', channels: ['bell'] },
	{ type: 'mod_action', label: 'Mod actions and appeal results', channels: ['bell', 'push'] },
	{
		type: 'mod_report',
		label: 'New reports to review (moderators)',
		channels: ['bell', 'push', 'telegram', 'discord'],
		moderatorsOnly: true
	},
	{
		type: 'legal_alert',
		label: 'Grievances and legal deadlines (admins)',
		channels: ['bell', 'push', 'telegram', 'discord'],
		moderatorsOnly: true
	},
	{ type: 'dm', label: 'New messages', channels: ['push', 'telegram'] },
	{ type: 'dm_request', label: 'Message requests', channels: ['push', 'telegram'] },
	{ type: 'trusted', label: 'Trusted colleague updates', channels: ['bell', 'push'] }
	// The weekly "Best of Cleed" digest isn't built yet, so it has no setting here (decided
	// 14 Dec 2026). Add { type: 'digest', ... } back when the digest job sends it.
];

export function channelDefault(type: EventType, channel: Channel): boolean {
	const e = EVENTS[type];
	if (channel === 'bell') return e.bell;
	if (channel === 'push') return e.push;
	return e.chat;
}

export function channelEnabled(
	prefs: { notify?: Record<string, Record<string, boolean>> },
	type: EventType,
	channel: Channel
): boolean {
	// Private messages never go to a Discord webhook: it's often a shared channel (decided
	// 14 Dec 2026), whatever the stored preference says.
	if (channel === 'discord' && PRIVATE_EVENTS.has(type)) return false;
	// Admin sign-in alerts can't be switched off and go only to the founder's own phone and Telegram.
	if (type === 'admin_signin') return channel === 'push' || channel === 'telegram';
	const set = prefs.notify?.[type]?.[channel];
	return typeof set === 'boolean' ? set : channelDefault(type, channel);
}

/** Message events (direct, group, requests, invites). */
export const PRIVATE_EVENTS = new Set<EventType>(['dm', 'dm_request']);
