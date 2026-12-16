// Build discovery (docs/last-minute-add-ons.md, item 10): shared limits and leaderboard periods.
export const DISCOVER_TAGLINE_MAX = 80;
export const DISCOVER_DESCRIPTION_MAX = 500;
/** Logos are square, 64–512 px a side, and go through /api/upload (≤ 200 KB). */
export const DISCOVER_LOGO_MIN = 64;
export const DISCOVER_LOGO_MAX = 512;
/** The size the browser resizes logos to before upload. */
export const DISCOVER_LOGO_SIZE = 256;
export const DISCOVER_DAILY_LISTINGS = 3;
/** Upvotes count from accounts at least a week old (the same anti-gaming rule as AI marks). */
export const DISCOVER_VOTE_MIN_ACCOUNT_MS = 7 * 24 * 3_600_000;

export const DISCOVER_PERIODS = [
	['today', 'Today'],
	['week', 'This week'],
	['month', 'This month'],
	['all', 'All time'],
	['new', 'New']
] as const;
export type DiscoverPeriod = (typeof DISCOVER_PERIODS)[number][0];

const IST = 5.5 * 3_600_000;
const DAY = 24 * 3_600_000;

/** Start of the period in IST, UTC+5:30 (days start at midnight IST, weeks on Monday). */
export function periodStart(period: DiscoverPeriod, now = Date.now()): number {
	if (period === 'all' || period === 'new') return 0;
	const local = now + IST;
	const dayStart = Math.floor(local / DAY) * DAY;
	if (period === 'today') return dayStart - IST;
	if (period === 'week') {
		const weekday = (new Date(dayStart).getUTCDay() + 6) % 7; // Monday = 0
		return dayStart - weekday * DAY - IST;
	}
	const d = new Date(dayStart);
	return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) - IST;
}

// Discover builds as the product leaderboard: the AI listing check, its estimate and top-4
// badges (build-spec › Discover builds).

/** Places on a board that can earn a badge, and how long one must be held. */
export const DISCOVER_TOP = 4;
export const DISCOVER_TOP_HOLD_MS = 24 * 3_600_000;
/** A listing needs this many upvotes to hold a top spot, so a quiet board gives no badges. */
export const DISCOVER_TOP_MIN_UPVOTES = 3;

/** Fields the AI check can point at, with the label the form shows. */
export const LISTING_FIELDS = {
	tagline: 'Tagline',
	description: 'Description',
	repoUrl: 'Repo link',
	liveUrl: 'Live link'
} as const;
export type ListingField = keyof typeof LISTING_FIELDS;
export type ListingIssue = { field: ListingField; message: string };
export type ListingCheck = { issues: ListingIssue[]; score: number; reason: string };

const ISSUE_MAX = 160;
const REASON_MAX = 200;
const noMarkup = (s: string) => !/<[a-z/!]/i.test(s);
const clean = (s: unknown) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

/** Schema check for the model's reply. Anything off means no AI result (schema checks only). */
export function parseListingCheck(raw: unknown): ListingCheck | null {
	let value: unknown = raw;
	if (typeof raw === 'string') {
		try {
			value = JSON.parse(raw);
		} catch {
			return null;
		}
	}
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const v = value as Record<string, unknown>;
	if (!Array.isArray(v.issues)) return null;
	const issues: ListingIssue[] = [];
	for (const item of v.issues) {
		if (!item || typeof item !== 'object') return null;
		const field = (item as Record<string, unknown>).field;
		const message = clean((item as Record<string, unknown>).problem);
		if (typeof field !== 'string' || !(field in LISTING_FIELDS)) return null;
		if (!message || message.length > ISSUE_MAX || !noMarkup(message)) return null;
		// One issue per field: the first one is the one the form shows.
		if (!issues.some((i) => i.field === field))
			issues.push({ field: field as ListingField, message });
	}
	const score = v.score;
	if (typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 10) return null;
	const reason = clean(v.reason);
	if (!reason || reason.length > REASON_MAX || !noMarkup(reason)) return null;
	return { issues: issues.slice(0, 4), score, reason };
}

/** The board key for the IST week containing `now`, e.g. week:2026-W51. */
export function weekBoard(now: number): string {
	const start = periodStart('week', now);
	const d = new Date(start + IST + 3 * DAY); // that week's Thursday names its ISO year and week
	const thursday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
	const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
	const week = Math.floor((thursday - yearStart) / (7 * DAY)) + 1;
	return `week:${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** Monday 00:00 IST that starts a week board, or null for a malformed key. */
export function weekBoardStart(board: string): number | null {
	const m = /^week:(\d{4})-W(\d{2})$/.exec(board);
	if (!m) return null;
	const year = Number(m[1]);
	const w = Number(m[2]);
	if (w < 1 || w > 53) return null;
	const jan4 = Date.UTC(year, 0, 4);
	const jan4Day = (new Date(jan4).getUTCDay() + 6) % 7;
	return jan4 - jan4Day * DAY + (w - 1) * 7 * DAY - IST;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** "All time" or "Week of 14 Dec 2026", for badges and the listing page. */
export function boardLabel(board: string): string | null {
	if (board === 'all') return 'All time';
	const start = weekBoardStart(board);
	if (start === null) return null;
	const d = new Date(start + IST);
	return `Week of ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
