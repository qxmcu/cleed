// Display formatting shared by server and browser.
// Spec (Microcopy): relative under 7 days ("3h", "2d"), then dates ("12 Mar"); full date and
// time on hover. Counts use international grouping (100,000): Cleed is global.

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Short relative time. `now` and `at` are epoch ms. Dates past 7 days use the IST calendar date. */
export function relativeTime(at: number, now: number = Date.now()): string {
	const diff = Math.max(0, now - at);
	if (diff < MIN) return 'now';
	if (diff < HOUR) return `${Math.floor(diff / MIN)}m`;
	if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
	if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d`;
	const d = istParts(at);
	const n = istParts(now);
	return d.year === n.year
		? `${d.day} ${MONTHS[d.month]}`
		: `${d.day} ${MONTHS[d.month]} ${d.year}`;
}

/** Full date and time for the hover title, in the viewer's zone when run in the browser. */
export function fullTime(at: number, timeZone?: string): string {
	return new Intl.DateTimeFormat('en-IN', {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone
	}).format(at);
}

const IST_OFFSET = 330 * MIN;
function istParts(at: number) {
	const d = new Date(at + IST_OFFSET);
	return { day: d.getUTCDate(), month: d.getUTCMonth(), year: d.getUTCFullYear() };
}

const grouping = new Intl.NumberFormat('en-GB');
/** 100000 → "100,000" */
export function formatCount(n: number): string {
	return grouping.format(n);
}

/** Bell and nav counts: shows "9+" above 9 (spec: Top bar). */
export function badgeCount(n: number, cap = 9): string {
	return n > cap ? `${cap}+` : String(n);
}

/** Seconds → "29:59" or "1:02:03" for countdown chips. */
export function countdown(seconds: number): string {
	const s = Math.max(0, Math.floor(seconds));
	const h = Math.floor(s / 3600);
	const m = Math.floor((s % 3600) / 60);
	const r = s % 60;
	const mm = h ? String(m).padStart(2, '0') : String(m);
	return h ? `${h}:${mm}:${String(r).padStart(2, '0')}` : `${mm}:${String(r).padStart(2, '0')}`;
}

const IST_LABEL = 'IST (UTC+5:30)';
/** Calendar date in IST, for server-rendered dates: "14 Dec 2026". */
export function istDate(at: number): string {
	const d = istParts(at);
	return `${d.day} ${MONTHS[d.month]} ${d.year}`;
}

/** Date and time in IST with the zone written out: "14 Dec 2026, 3:30 PM IST (UTC+5:30)". */
export function istDateTime(at: number): string {
	const d = new Date(at + IST_OFFSET);
	const h = d.getUTCHours();
	const m = String(d.getUTCMinutes()).padStart(2, '0');
	return `${istDate(at)}, ${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'} ${IST_LABEL}`;
}
