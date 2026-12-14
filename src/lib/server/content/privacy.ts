// Settings › Privacy and safety (build-spec › Settings): blocked and muted people, people hidden
// from the member's comments, muted words, who can @mention them, and search-engine visibility.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';

export const MUTED_WORDS_MAX = 50;
/** Blocked communities read per request; far more than anyone needs. */
export const BLOCKED_COMMUNITIES_MAX = 200;

type Person = { id: string; handle: string; name: string };

export async function loadPrivacy(db: Db, me: SessionUser) {
	const [people, words, communities] = await Promise.all([
		db.all<{ kind: string; id: string; handle: string; display_name: string }>(
			`SELECT 'block' AS kind, u.id, u.handle, u.display_name FROM blocks b JOIN users u ON u.id = b.blocked_id
			  WHERE b.user_id = ?1
			 UNION ALL
			 SELECT m.kind, u.id, u.handle, u.display_name FROM mutes m JOIN users u ON u.id = m.muted_id
			  WHERE m.user_id = ?1
			 LIMIT 600`,
			me.id
		),
		db.all<{ word: string }>(
			'SELECT word FROM muted_words WHERE user_id = ? ORDER BY word LIMIT ?',
			me.id,
			MUTED_WORDS_MAX
		),
		db.all<{ slug: string; name: string }>(
			`SELECT c.slug, c.name FROM community_blocks b JOIN communities c ON c.id = b.community_id
			  WHERE b.user_id = ? ORDER BY c.name LIMIT ?`,
			me.id,
			BLOCKED_COMMUNITIES_MAX
		)
	]);
	const list = (kind: string): Person[] =>
		people
			.filter((p) => p.kind === kind)
			.map((p) => ({ id: p.id, handle: p.handle, name: p.display_name }));
	return {
		blocked: list('block'),
		muted: list('mute'),
		hidden: list('hide_comments'),
		blockedCommunities: communities,
		mutedWords: words.map((w) => w.word),
		mentions: me.prefs.mentions === 'following' ? 'following' : 'everyone',
		adult: me.ageBand === '18+',
		searchIndex: me.ageBand === '18+' && me.prefs.searchIndex !== false
	};
}

/** The member's muted words, for hiding posts and comments that contain one. */
export async function mutedWords(db: Db, userId: string): Promise<string[]> {
	return (
		await db.all<{ word: string }>(
			'SELECT word FROM muted_words WHERE user_id = ? LIMIT ?',
			userId,
			MUTED_WORDS_MAX
		)
	).map((w) => w.word);
}

/** Ids of the communities the member blocked, for keeping their posts out of feeds. */
export async function blockedCommunityIds(db: Db, userId: string): Promise<Set<string>> {
	const rows = await db.all<{ community_id: string }>(
		'SELECT community_id FROM community_blocks WHERE user_id = ? LIMIT ?',
		userId,
		BLOCKED_COMMUNITIES_MAX
	);
	return new Set(rows.map((r) => r.community_id));
}

/** Whether a text contains a muted word (case-insensitive, whole words). */
export function hasMutedWord(text: string, words: string[]): boolean {
	if (!words.length || !text) return false;
	const lower = text.toLowerCase();
	const edge = (c: string | undefined) => !c || !/[\p{L}\p{N}_]/u.test(c);
	return words.some((w) => {
		for (let at = lower.indexOf(w); at >= 0; at = lower.indexOf(w, at + 1))
			if (edge(lower[at - 1]) && edge(lower[at + w.length])) return true;
		return false;
	});
}
