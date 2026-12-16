// README badges (build-spec › Feedback forms, Product leaderboard): small SVG images served by
// cleed.fyi, with Markdown and HTML snippets to paste into a README. Badge text is fixed or
// numeric only, so no member-written text ever reaches the SVG.

export type BadgeKind =
	{ kind: 'feedback' } | { kind: 'top'; rank: number; period: 'week' | 'all' };

/** Fixed label and message for each badge. */
export function badgeText(b: BadgeKind): { label: string; message: string } {
	if (b.kind === 'feedback') return { label: 'cleed', message: 'Give feedback' };
	return {
		label: 'cleed',
		message: `#${b.rank} ${b.period === 'week' ? 'of the week' : 'all time'}`
	};
}

// Widths in px for 11 px Verdana, close to how shields-style badges are measured. Characters not
// listed count as 7 px. Measured once; the badge only needs to look right, not be exact.
const NARROW = new Set([...'iljtfr.,:;!| ']);
const WIDE = new Set([...'mwMW#@']);
export function textWidth(text: string) {
	let w = 0;
	for (const ch of text) w += NARROW.has(ch) ? 4 : WIDE.has(ch) ? 10 : 7;
	return w;
}

/**
 * Colours mirror tokens.css (canvas, raised, text, accent): an SVG served as an image can't
 * read CSS variables, so the values are repeated here on purpose.
 */
const BADGE_COLOURS = {
	label: '#2e2b28',
	labelText: '#ece8e1',
	message: '#c65d3b',
	messageText: '#141312'
} as const;

export const BADGE_HEIGHT = 20;

export function badgeSvg(b: BadgeKind): string {
	const { label, message } = badgeText(b);
	const lw = textWidth(label) + 12;
	const mw = textWidth(message) + 12;
	const w = lw + mw;
	const c = BADGE_COLOURS;
	const title = `${label}: ${message}`;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${BADGE_HEIGHT}" role="img" aria-label="${title}"><title>${title}</title><rect width="${lw}" height="${BADGE_HEIGHT}" rx="2" fill="${c.label}"/><rect x="${lw}" width="${mw}" height="${BADGE_HEIGHT}" fill="${c.message}"/><rect x="${w - 2}" width="2" height="${BADGE_HEIGHT}" rx="1" fill="${c.message}"/><g font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle"><text x="${lw / 2}" y="14" fill="${c.labelText}">${label}</text><text x="${lw + mw / 2}" y="14" fill="${c.messageText}" font-weight="bold">${message}</text></g></svg>`;
}

/** Image URL, size and copy-paste snippets for a badge that links to `target`. */
export function badgeSnippets(origin: string, image: string, target: string, alt: string) {
	const { width, height } = { width: undefined as number | undefined, height: BADGE_HEIGHT };
	const src = `${origin}${image}`;
	const href = `${origin}${target}`;
	const safeAlt = alt.replace(/[[\]<>"&]/g, '');
	return {
		image,
		width,
		height,
		alt: safeAlt,
		markdown: `[![${safeAlt}](${src})](${href})`,
		html: `<a href="${href}"><img src="${src}" alt="${safeAlt}" height="${height}"></a>`
	};
}

export function feedbackBadge(origin: string, formUrl: string, buildName: string) {
	return badgeSnippets(
		origin,
		'/badge/feedback.svg',
		formUrl,
		`Give feedback on ${buildName} on Cleed`
	);
}
