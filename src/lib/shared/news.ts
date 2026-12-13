// News rules shared by the Worker, the ingest script in GitHub Actions and the tests
// (blueprint › News page; build-spec › Screens › News, API › News).
import { INTEREST_TOPICS, isInterest, type InterestId } from './interests.ts';

export const NEWS_PAGE = 25;
export const NEWS_KEEP_MS = 30 * 86_400_000;
export const BRIEF_MAX_WORDS = 60;
/** Tier B shows the feed's own excerpt, cut to this length. */
export const EXCERPT_MAX = 300;
/** Tier A full text is plain paragraphs, capped so one item stays small. */
export const BODY_MAX = 20_000;
export const TITLE_MAX = 200;
export const INGEST_BATCH_MAX = 20;
/** New Tier B items briefed per ingest request (one Workers AI call each). */
export const BRIEFS_PER_BATCH = 10;

export const NEWS_TABS = ['for-you', 'latest', 'discussed'] as const;
export type NewsTab = (typeof NEWS_TABS)[number];

/** Filter chips: All, India, AI, Security, Web, Open source. */
export const NEWS_FILTERS = [
	{ id: '', label: 'All' },
	{ id: 'india_tech', label: 'India' },
	{ id: 'ai', label: 'AI' },
	{ id: 'security', label: 'Security' },
	{ id: 'web', label: 'Web' },
	{ id: 'open_source', label: 'Open source' }
] as const;

export const topicLabel = (t: string) => INTEREST_TOPICS.find((i) => i.id === t)?.label ?? t;

/** Drops tracking parameters, the fragment, default ports and trailing slashes. */
export function canonicalUrl(raw: string): string | null {
	let u: URL;
	try {
		u = new URL(raw.trim());
	} catch {
		return null;
	}
	if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
	if (u.username || u.password) return null;
	u.protocol = 'https:';
	u.hash = '';
	u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
	for (const key of [...u.searchParams.keys()]) {
		if (/^(utm_|fbclid$|gclid$|mc_|ref$|ref_src$|source$)/i.test(key)) u.searchParams.delete(key);
	}
	u.searchParams.sort();
	let s = u.toString();
	if (u.pathname !== '/' && s.endsWith('/') && !u.search) s = s.slice(0, -1);
	return s;
}

const KEYWORDS: [InterestId, RegExp][] = [
	['ai', /\b(ai|llms?|gpt|gemini|claude|llama|machine learning|neural|openai|anthropic|model)\b/i],
	['security', /\b(cve-\d|vulnerab|exploit|advisory|malware|ransomware|patch|security|breach)/i],
	['web', /\b(browser|javascript|typescript|css|html|web|http|node\.?js|deno|react|svelte)\b/i],
	['mobile', /\b(android|ios|iphone|mobile|kotlin|swift|flutter)\b/i],
	['open_source', /\b(open[- ]source|github|gitlab|linux|apache|mit licen[cs]e|maintainers?)\b/i],
	['design', /\b(design|ux|ui|figma|typography|accessibility)\b/i],
	['game_dev', /\b(game|unity|unreal|godot|gaming)\b/i],
	['hardware', /\b(chip|semiconductor|cpu|gpu|arduino|raspberry pi|hardware|robot)/i],
	['research', /\b(paper|arxiv|research|study|researchers)\b/i],
	['startups', /\b(startup|funding|founder|raises|seed round|series [ab])\b/i],
	['india_tech', /\b(india|indian|meity|digital india|upi|aadhaar|bengaluru|bangalore|isro|pib)\b/i]
];

/** 1–3 topics: the source's own topic first, then keyword matches on the headline and excerpt. */
export function tagTopics(sourceTopic: string, text: string, extra: string[] = []): InterestId[] {
	const out: InterestId[] = [];
	const add = (t: string) => {
		if (isInterest(t) && !out.includes(t) && out.length < 3) out.push(t);
	};
	add(sourceTopic);
	extra.forEach(add);
	for (const [topic, re] of KEYWORDS) if (re.test(text)) add(topic);
	return out;
}

export function wordCount(s: string) {
	return s.trim().split(/\s+/).filter(Boolean).length;
}

/** Cuts text to n words, adding an ellipsis when it was longer. */
export function clipWords(s: string, n: number) {
	const words = s.trim().split(/\s+/).filter(Boolean);
	return words.length <= n ? words.join(' ') : words.slice(0, n).join(' ') + '…';
}

export function clipChars(s: string, n: number) {
	const chars = [...s.trim()];
	return chars.length <= n
		? chars.join('')
		: chars
				.slice(0, n - 1)
				.join('')
				.trimEnd() + '…';
}

/** For you score: topic match × freshness × source weight, with a boost for discussed items. */
export function forYouScore(
	item: { topics: string[]; publishedAt: number; discussionCount: number; sourceWeight: number },
	weights: Record<string, number>,
	now: number
) {
	const match = item.topics.reduce((m, t) => Math.max(m, weights[t] ?? 0), 0);
	if (match <= 0) return 0;
	const hours = Math.max(0, (now - item.publishedAt) / 3_600_000);
	const freshness = 1 / Math.pow(hours + 2, 0.8);
	const discussed = 1 + Math.log10(item.discussionCount + 1);
	return match * freshness * item.sourceWeight * discussed;
}
