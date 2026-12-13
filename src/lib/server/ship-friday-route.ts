// Shared loaders for /ship-friday (this week's board) and /ship-friday/:week (results).
import { env } from 'cloudflare:workers';
import type { Db } from './db.ts';
import type { SessionUser } from './auth/session.ts';
import {
	entriesOpen,
	helpfulThisWeek,
	istWeek,
	latestScoredWeek,
	loadWeek,
	pastWeeks,
	weekBounds,
	weekLabel
} from './content/ship-friday.ts';
import { SHIP_FRIDAY_HELPFUL, SHIP_FRIDAY_TOP } from '../shared/progression.ts';

export async function loadBoard(db: Db, me: SessionUser | null, now = Date.now()) {
	const week = istWeek(now);
	const [entries, latest, past] = await Promise.all([
		loadWeek(db, me, week),
		latestScoredWeek(db),
		pastWeeks(db)
	]);
	const results = latest ? await loadWeek(db, me, latest, SHIP_FRIDAY_TOP) : [];
	let mine: {
		isBuilder: boolean;
		helpful: number;
		needed: number;
		entered: boolean;
	} | null = null;
	if (me) {
		const entered = await db.first<{ n: number }>(
			'SELECT 1 AS n FROM ship_friday INDEXED BY ship_friday_week_user WHERE week = ? AND user_id = ?',
			week,
			me.id
		);
		mine = {
			isBuilder: me.isBuilder || me.role === 'admin',
			helpful: await helpfulThisWeek(env, me.id, now),
			needed: SHIP_FRIDAY_HELPFUL,
			entered: !!entered
		};
	}
	return {
		week,
		label: weekLabel(week),
		open: entriesOpen(now),
		entries,
		latest: latest ? { week: latest, label: weekLabel(latest), results } : null,
		past: past.map((w) => ({ week: w, label: weekLabel(w) })),
		mine
	};
}

export async function loadResults(db: Db, me: SessionUser | null, week: string, now = Date.now()) {
	const b = weekBounds(week);
	if (!b) return null;
	const entries = await loadWeek(db, me, week);
	return {
		week,
		label: weekLabel(week),
		current: now >= b.start && now < b.end,
		future: now < b.start,
		scored: entries.some((e) => e.rank !== null),
		entries
	};
}
