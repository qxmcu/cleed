// Push, Telegram and Discord delivery goes through notify_outbox: one row per channel,
// held until quiet hours end. The outbox is flushed by the scheduled job (and right away,
// in the background, for events outside quiet hours), at most one push per member per
// 10 minutes, bundling what piled up ("3 new replies").
import { ulid } from '../../shared/ulid.ts';
import type { UserPrefs } from '../auth/session.ts';
import { channelEnabled, type EventType } from './events.ts';
import { flushOutbox } from './flush.ts';

export const DEFAULT_QUIET = { enabled: true, start: '22:00', end: '08:00' } as const;
const IST_OFFSET_MS = 330 * 60_000;

export type Delivery = {
	userId: string;
	type: EventType;
	prefs: UserPrefs;
	text: string;
	url: string;
	groupKey: string | null;
};

const toMinutes = (hhmm: string) => {
	const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	return h < 24 && min < 60 ? h * 60 + min : null;
};

/** When a message may go out: now, or the end of the member's quiet hours (IST). */
export function releaseTime(prefs: UserPrefs, now = Date.now()): number {
	const q = prefs.quietHours ?? DEFAULT_QUIET;
	if (!q.enabled) return now;
	const start = toMinutes(q.start);
	const end = toMinutes(q.end);
	if (start === null || end === null || start === end) return now;
	const ist = new Date(now + IST_OFFSET_MS);
	const minute = ist.getUTCHours() * 60 + ist.getUTCMinutes();
	const inQuiet = start < end ? minute >= start && minute < end : minute >= start || minute < end;
	if (!inQuiet) return now;
	const minutesUntilEnd = (end - minute + 1440) % 1440;
	const release = now + minutesUntilEnd * 60_000;
	return release - (release % 60_000);
}

export async function deliver(
	env: Env,
	d: Delivery,
	now = Date.now(),
	opts: { flush?: boolean } = {}
): Promise<void> {
	const channels = (['push', 'telegram', 'discord'] as const).filter((c) =>
		channelEnabled(d.prefs, d.type, c)
	);
	if (!channels.length) return;
	// Legal deadlines (2–3 hours) can't wait for quiet hours to end (emergency runbook step 1), and
	// nor can an admin sign-in alert.
	const urgent = d.type === 'legal_alert' || d.type === 'admin_signin';
	const sendAfter = urgent ? now : releaseTime(d.prefs, now);
	const payload = JSON.stringify({ type: d.type, text: d.text, url: d.url, group: d.groupKey });
	await env.DB.batch(
		channels.map((channel) =>
			env.DB.prepare(
				'INSERT INTO notify_outbox (id, user_id, channel, payload, send_after) VALUES (?, ?, ?, ?, ?)'
			).bind(ulid(now), d.userId, channel, payload, sendAfter)
		)
	);
	// Outside quiet hours it goes out now (bundling still applies); otherwise the job sends it.
	if (sendAfter <= now && opts.flush !== false)
		await flushOutbox(env, { userId: d.userId, now, budget: 6 }).catch(() => undefined);
}
