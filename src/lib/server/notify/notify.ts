// Creates in-site notifications (the bell) and hands the event to the other channels.
// Grouped events ("Asha and 4 others upvoted your build") update the unread row with the same
// group key instead of adding a new one.
import { ulid } from '../../shared/ulid.ts';
import { channelEnabled, EVENTS, type EventType } from './events.ts';
import { deliver } from './deliver.ts';
import type { UserPrefs } from '../auth/session.ts';

export type NewNotification = {
	userId: string;
	type: EventType;
	actorId?: string | null;
	/** What it links to: post:<id>, comment:<postId>:<commentId>, user:<handle>, settings:sign-in. */
	target: string;
	groupKey?: string;
	/** Short title for push/Telegram/Discord, without private content. */
	text: string;
	url: string;
};

export async function notify(
	env: Env,
	n: NewNotification,
	now = Date.now(),
	opts: { flush?: boolean } = {}
): Promise<void> {
	if (n.actorId && n.actorId === n.userId) return;
	const user = await env.DB.prepare('SELECT prefs, status FROM users WHERE id = ?')
		.bind(n.userId)
		.first<{ prefs: string; status: string }>();
	// A banned member still hears about decisions on their account (and appeal outcomes).
	if (!user || user.status === 'deleting' || (user.status === 'banned' && n.type !== 'mod_action'))
		return;
	let prefs: UserPrefs;
	try {
		prefs = JSON.parse(user.prefs) as UserPrefs;
	} catch {
		prefs = {};
	}
	if (n.actorId) {
		// Blocked or muted members don't ring the bell (a mute is quiet on purpose).
		const silenced = await env.DB.prepare(
			`SELECT 1 FROM blocks WHERE user_id = ?1 AND blocked_id = ?2
			 UNION ALL SELECT 1 FROM mutes WHERE user_id = ?1 AND muted_id = ?2 AND kind = 'mute' LIMIT 1`
		)
			.bind(n.userId, n.actorId)
			.first();
		if (silenced) return;
	}

	if (channelEnabled(prefs, n.type, 'bell')) {
		const grouped = EVENTS[n.type].group && n.groupKey;
		let updated = false;
		if (grouped) {
			const res = await env.DB.prepare(
				`UPDATE notifications SET grouped_count = grouped_count + 1, actor_id = ?, created_at = ?, url = ?
				  WHERE user_id = ? AND group_key = ? AND read_at IS NULL`
			)
				.bind(n.actorId ?? null, now, n.url, n.userId, n.groupKey)
				.run();
			updated = (res.meta.changes ?? 0) > 0;
		}
		if (!updated) {
			await env.DB.prepare(
				`INSERT INTO notifications (id, user_id, type, actor_id, target, group_key, url, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
			)
				.bind(
					ulid(now),
					n.userId,
					n.type,
					n.actorId ?? null,
					n.target,
					n.groupKey ?? null,
					n.url,
					now
				)
				.run();
		}
	}
	await deliver(
		env,
		{
			userId: n.userId,
			type: n.type,
			prefs,
			text: n.text,
			url: n.url,
			groupKey: n.groupKey ?? null
		},
		now,
		opts
	);
}
