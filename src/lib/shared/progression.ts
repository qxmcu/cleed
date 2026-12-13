// Craft rank, Marks, the feedback queue and Ship Friday: every threshold in one place
// (blueprint › Gamified in the editorial style; build-spec › Key user flows 6 and 7).
// Craft rank counts only builds shipped and helpful reviews given, never posts, so it can't be
// farmed with spam. Change a number here and the next recalculation applies it.

/** A "ship" is a live, listed build (imported drafts count once launched). */
export type Progress = { builds: number; helpful: number };

export const CRAFT_RANKS = [
	{ id: 'apprentice', label: 'Apprentice', builds: 0, helpful: 0 },
	{ id: 'maker', label: 'Maker', builds: 1, helpful: 2 },
	{ id: 'craftsperson', label: 'Craftsperson', builds: 5, helpful: 10 },
	{ id: 'master', label: 'Master', builds: 15, helpful: 40 }
] as const;
export type CraftRank = (typeof CRAFT_RANKS)[number]['id'];

/** Highest rank whose build AND helpful-review thresholds are both met. */
export function craftRank(p: Progress): CraftRank {
	let rank: CraftRank = 'apprentice';
	for (const r of CRAFT_RANKS) if (p.builds >= r.builds && p.helpful >= r.helpful) rank = r.id;
	return rank;
}

export const craftLabel = (id: string) =>
	CRAFT_RANKS.find((r) => r.id === id)?.label ?? 'Apprentice';

/** Marks earned from counters. Ship Friday Top 5, Community Founder and Early Member are
 *  awarded where those events happen. */
export const MARKS = [
	{ id: 'first_ship', label: 'First Ship', builds: 1 },
	{ id: 'five_ships', label: '5 Ships', builds: 5 },
	{ id: 'ten_ships', label: '10 Ships', builds: 10 },
	{ id: 'ship_friday_top5', label: 'Ship Friday Top 5' },
	{ id: 'helpful_critic', label: 'Helpful Critic', helpful: 10 },
	{ id: 'mentor', label: 'Mentor', helpful: 50 },
	{ id: 'community_founder', label: 'Community Founder' },
	{ id: 'early_member', label: 'Early Member' }
] as const;
export type MarkId = (typeof MARKS)[number]['id'];

export function marksFor(p: Progress): MarkId[] {
	return MARKS.flatMap((m) => {
		if ('builds' in m && p.builds >= m.builds) return [m.id];
		if ('helpful' in m && p.helpful >= m.helpful) return [m.id];
		return [];
	});
}

/** Early Member: the first 500 accounts. */
export const EARLY_MEMBER_LIMIT = 500;

/** Karma for a full review the author marks Helpful (approved Phase 2 value). */
export const HELPFUL_KARMA = 10;
/** Karma for a Ship Friday top-5 finish (approved Phase 2 value). */
export const SHIP_FRIDAY_KARMA = 25;
/** Marking Helpful can be undone only within this window. */
export const HELPFUL_UNDO_MS = 24 * 3_600_000;
/** Reviewers may edit their review within this window. */
export const FEEDBACK_EDIT_MS = 7 * 24 * 3_600_000;

/** Helpful full reviews it takes to put one build in the feedback queue. */
export const QUEUE_COST = 2;
/** A queued build leaves "Needs feedback" after this many full reviews, or after QUEUE_MAX_MS. */
export const QUEUE_FULL_REVIEWS = 3;
export const QUEUE_MAX_MS = 14 * 24 * 3_600_000;

/** Ship Friday: helpful reviews needed in the same IST week to enter, and how many win. */
export const SHIP_FRIDAY_HELPFUL = 2;
export const SHIP_FRIDAY_TOP = 5;
/** Votes from accounts younger than this at vote time don't count toward Ship Friday. */
export const SHIP_FRIDAY_MIN_VOTER_AGE_MS = 7 * 24 * 3_600_000;
