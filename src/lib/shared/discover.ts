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
