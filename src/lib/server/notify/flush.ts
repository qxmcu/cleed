import { dailyCount } from '../moderation/metrics.ts';
// Sends what is due in notify_outbox. Each member's due items per channel go out as one
// message ("3 new replies"); pushes go at most once per 10 minutes when bundling is on.
// Called by the scheduled job and, for one member, right after an event outside quiet hours.
import { decrypt } from '../crypto.ts';
import type { UserPrefs } from '../auth/session.ts';
import { sendPush } from './webpush.ts';
import { sendDiscord, sendTelegram } from './chat.ts';
import { channelEnabled, EVENTS, type EventType } from './events.ts';

export const PUSH_BUNDLE_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const DISCORD_MAX_FAILURES = 3;
/** How long a flush holds the rows it claimed; a crashed flush's rows come back after this. */
const CLAIM_MS = 2 * 60_000;

type Row = {
	id: string;
	user_id: string;
	channel: 'push' | 'telegram' | 'discord';
	payload: string;
	attempts: number;
};
type Payload = { type: string; text: string; url: string; group: string | null };

const NOUNS: Record<string, string> = {
	reply: 'replies',
	mention: 'mentions',
	feedback: 'feedback notes',
	upvote: 'upvotes',
	follow: 'followers'
};

export function bundle(items: Payload[]): {
	title: string;
	body: string;
	url: string;
	tag: string;
} {
	if (items.length === 1) {
		const p = items[0]!;
		return { title: 'Cleed', body: p.text, url: p.url, tag: p.group ?? p.type };
	}
	const types = new Set(items.map((p) => p.type));
	const groups = new Set(items.map((p) => p.group));
	const only = types.size === 1 ? [...types][0]! : null;
	const body =
		only && NOUNS[only]
			? `${items.length} new ${NOUNS[only]}`
			: `${items.length} new notifications`;
	// One link only when every item points at the same page; otherwise the notifications list.
	const urls = new Set(items.map((p) => p.url));
	// Messages from several chats open the inbox (DMs aren't listed under notifications, 7·M4).
	const messagesOnly = items.every((p) => p.type === 'dm' || p.type === 'dm_request');
	const url =
		groups.size === 1 && urls.size === 1 && items[0]!.url
			? items[0]!.url
			: messagesOnly
				? '/messages'
				: '/notifications';
	return { title: 'Cleed', body, url, tag: only ?? 'bundle' };
}

export type FlushStats = { sent: number; deferred: number; dropped: number };

export async function flushOutbox(
	env: Env,
	opts: { userId?: string; now?: number; budget?: number } = {}
): Promise<FlushStats> {
	const now = opts.now ?? Date.now();
	let budget = opts.budget ?? 40; // outbound requests, under the 50-subrequest limit
	const stats: FlushStats = { sent: 0, deferred: 0, dropped: 0 };
	// Claim the due rows in one statement (pushing send_after past the claim window), so two
	// flushes running at once never send the same row twice.
	const rows = opts.userId
		? await env.DB.prepare(
				`UPDATE notify_outbox SET send_after = ?
				  WHERE id IN (SELECT id FROM notify_outbox WHERE user_id = ? AND send_after <= ? LIMIT 50)
				  RETURNING id, user_id, channel, payload, attempts`
			)
				.bind(now + CLAIM_MS, opts.userId, now)
				.all<Row>()
		: await env.DB.prepare(
				`UPDATE notify_outbox SET send_after = ?
				  WHERE id IN (SELECT id FROM notify_outbox WHERE send_after <= ? ORDER BY send_after LIMIT 200)
				  RETURNING id, user_id, channel, payload, attempts`
			)
				.bind(now + CLAIM_MS, now)
				.all<Row>();
	if (!rows.results.length) return stats;

	const groups = new Map<string, Row[]>();
	for (const r of rows.results) {
		const k = `${r.user_id}|${r.channel}`;
		groups.set(k, [...(groups.get(k) ?? []), r]);
	}
	const userIds = [...new Set(rows.results.map((r) => r.user_id))];
	const prefsById = new Map<string, UserPrefs>();
	for (let i = 0; i < userIds.length; i += 90) {
		const part = userIds.slice(i, i + 90);
		const res = await env.DB.prepare(
			`SELECT id, prefs FROM users WHERE id IN (${part.map(() => '?').join(',')})`
		)
			.bind(...part)
			.all<{ id: string; prefs: string }>();
		for (const u of res.results) {
			try {
				prefsById.set(u.id, JSON.parse(u.prefs) as UserPrefs);
			} catch {
				prefsById.set(u.id, {});
			}
		}
	}

	const done: string[] = [];
	const retry: string[] = [];
	const after: D1PreparedStatement[] = [];

	for (const [key, items] of groups) {
		if (budget <= 0) break;
		const [userId, channel] = key.split('|') as [string, Row['channel']];
		const prefs = prefsById.get(userId);
		if (!prefs) {
			done.push(...items.map((r) => r.id));
			stats.dropped += items.length;
			continue;
		}
		// Settings may have changed since the item was queued: drop what the member turned off.
		const wanted = items.filter((r) => {
			const type = (JSON.parse(r.payload) as Payload).type;
			return !(type in EVENTS) || channelEnabled(prefs, type as EventType, channel);
		});
		if (wanted.length < items.length) {
			done.push(...items.filter((r) => !wanted.includes(r)).map((r) => r.id));
			stats.dropped += items.length - wanted.length;
		}
		if (!wanted.length) continue;
		const ids = wanted.map((r) => r.id);
		const msg = bundle(wanted.map((r) => JSON.parse(r.payload) as Payload));

		if (channel === 'push') {
			const subs = await env.DB.prepare(
				'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ? LIMIT 10'
			)
				.bind(userId)
				.all<{ id: string; endpoint: string; p256dh: string; auth: string }>();
			if (!subs.results.length) {
				done.push(...ids);
				stats.dropped += ids.length;
				continue;
			}
			if (prefs.bundlePush !== false) {
				// Take the 10-minute slot before sending, so a second flush can't send in parallel.
				const slot = await env.DB.prepare(
					`INSERT INTO counters (key, value) VALUES (?1, ?2)
					 ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE counters.value <= ?3`
				)
					.bind(`push_last:${userId}`, now, now - PUSH_BUNDLE_MS)
					.run();
				const last = slot.meta.changes
					? null
					: await env.DB.prepare('SELECT value FROM counters WHERE key = ?')
							.bind(`push_last:${userId}`)
							.first<{ value: number }>();
				if (last) {
					// Hold until the 10-minute window ends; the next flush picks it up.
					after.push(
						env.DB.prepare(
							`UPDATE notify_outbox SET send_after = ? WHERE id IN (${ids.map(() => '?').join(',')})`
						).bind(last.value + PUSH_BUNDLE_MS, ...ids)
					);
					stats.deferred += ids.length;
					continue;
				}
			}
			let delivered = false;
			let retryable = false;
			for (const s of subs.results) {
				if (budget-- <= 0) break;
				const res = await sendPush(env, s, msg);
				if (!res.ok) after.push(dailyCount(env, 'push_failures', 1, now));
				if (res.ok) {
					delivered = true;
					after.push(
						env.DB.prepare('UPDATE push_subscriptions SET last_ok = ? WHERE id = ?').bind(now, s.id)
					);
				} else if (res.gone)
					after.push(env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id));
				else if (res.retry) retryable = true;
			}
			if (delivered) {
				stats.sent++;
				after.push(
					env.DB.prepare(
						'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'
					).bind(`push_last:${userId}`, now)
				);
			}
			if (!delivered && retryable) retry.push(...ids);
			else done.push(...ids);
			continue;
		}

		const conn = await env.DB.prepare(
			'SELECT id, target_enc, failures FROM connections WHERE user_id = ? AND kind = ? AND active = 1 AND target_enc IS NOT NULL LIMIT 1'
		)
			.bind(userId, channel)
			.first<{ id: string; target_enc: string; failures: number }>();
		if (!conn) {
			done.push(...ids);
			stats.dropped += ids.length;
			continue;
		}
		budget--;
		const target = await decrypt(conn.target_enc, env.DATA_KEY);
		const text = `${msg.body}\n${env.PUBLIC_ORIGIN}${msg.url}`;
		const res =
			channel === 'telegram'
				? await sendTelegram(env, target, text)
				: await sendDiscord(env, target, text);
		if (res.ok) {
			stats.sent++;
			done.push(...ids);
			if (conn.failures)
				after.push(
					env.DB.prepare('UPDATE connections SET failures = 0 WHERE id = ?').bind(conn.id)
				);
		} else if (channel === 'telegram') {
			if (res.blocked)
				after.push(env.DB.prepare('UPDATE connections SET active = 0 WHERE id = ?').bind(conn.id));
			(res.blocked ? done : retry).push(...ids);
		} else {
			const failures = conn.failures + 1;
			after.push(
				failures >= DISCORD_MAX_FAILURES
					? env.DB.prepare('DELETE FROM connections WHERE id = ?').bind(conn.id)
					: env.DB.prepare('UPDATE connections SET failures = ? WHERE id = ?').bind(
							failures,
							conn.id
						)
			);
			(failures >= DISCORD_MAX_FAILURES ? done : retry).push(...ids);
		}
	}

	const byId = new Map(rows.results.map((r) => [r.id, r]));
	const giveUp = retry.filter((id) => (byId.get(id)?.attempts ?? 0) + 1 >= MAX_ATTEMPTS);
	const again = retry.filter((id) => !giveUp.includes(id));
	const del = [...done, ...giveUp];
	for (let i = 0; i < del.length; i += 90) {
		const part = del.slice(i, i + 90);
		after.push(
			env.DB.prepare(
				`DELETE FROM notify_outbox WHERE id IN (${part.map(() => '?').join(',')})`
			).bind(...part)
		);
	}
	for (let i = 0; i < again.length; i += 90) {
		const part = again.slice(i, i + 90);
		after.push(
			env.DB.prepare(
				`UPDATE notify_outbox SET attempts = attempts + 1, send_after = ? WHERE id IN (${part.map(() => '?').join(',')})`
			).bind(now + 5 * 60_000, ...part)
		);
	}
	if (after.length) await env.DB.batch(after);
	return stats;
}
