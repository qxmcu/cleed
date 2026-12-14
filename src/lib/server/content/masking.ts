// How short lines (titles, build names, one-liners) are masked for one viewer: swears when the
// viewer masks them, and the admin's slur list always, as bodies are (6·L5).
import type { SessionUser } from '../auth/session.ts';
import type { Db } from '../db.ts';
import { masksSwears } from '../permissions.ts';
import { maskLine } from './swears.ts';

export type Masking = {
	mask: boolean;
	/** The admin's swear and slur lists, masked along with the built-in list when masking is on. */
	masked?: ReadonlySet<string>;
	/** The admin's slur list, masked whatever the setting. */
	always?: ReadonlySet<string>;
};

/** The viewer's masking with the admin's word lists (two rows read). */
export async function masking(db: Db, me: SessionUser | null): Promise<Masking> {
	const mask = masksSwears(me);
	const rows = await db
		.all<{ key: string; value: string }>(
			"SELECT key, value FROM moderation_controls WHERE key IN ('swear_words', 'slur_words')"
		)
		.catch(() => []);
	const list = (key: string): string[] => {
		try {
			const value: unknown = JSON.parse(rows.find((r) => r.key === key)?.value ?? '[]');
			return Array.isArray(value) ? value.filter((w): w is string => typeof w === 'string') : [];
		} catch {
			return [];
		}
	};
	const slurs = list('slur_words');
	return {
		mask,
		masked: new Set([...slurs, ...list('swear_words')]),
		always: new Set(slurs)
	};
}

export function line(text: string, m: Masking): string;
export function line(text: string | null, m: Masking): string | null;
export function line(text: string | null, m: Masking): string | null {
	return text ? maskLine(text, m.mask, m) : text;
}
