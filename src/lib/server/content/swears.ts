// Swear-word masking (blueprint › Swear-word masking), done once at write time; both versions are
// stored. Catches l33t-speak (sh1t, f@ck), repeated letters (fuuuck) and spaced-out letters
// (f u c k, f.u.c.k) by matching on a normalised copy of the text that keeps the original
// positions. Whole words only, so Scunthorpe, Dickens and cocktail are left alone.
// The list covers English plus Hinglish, Manglish, Tamil and Kannada swears.

const ROOTS: { root: string; suffixes: string[] }[] = [
	{
		root: 'fuck',
		suffixes: ['', 's', 'ed', 'er', 'ers', 'ing', 'in', 'face', 'head', 'off', 'up', 'wit', 'tard']
	},
	{ root: 'motherfuck', suffixes: ['er', 'ers', 'ing', 'in'] },
	{
		root: 'shit',
		suffixes: [
			'',
			's',
			'ty',
			'tier',
			'ting',
			'ted',
			'head',
			'hole',
			'show',
			'load',
			'post',
			'storm',
			'face'
		]
	},
	{ root: 'bullshit', suffixes: ['', 'ting', 'ter'] },
	{ root: 'bitch', suffixes: ['', 'es', 'y', 'ing', 'ass'] },
	{ root: 'cunt', suffixes: ['', 's'] },
	{ root: 'asshole', suffixes: ['', 's'] },
	{ root: 'arsehole', suffixes: ['', 's'] },
	{ root: 'bastard', suffixes: ['', 's'] },
	{ root: 'dickhead', suffixes: ['', 's'] },
	{ root: 'wanker', suffixes: ['', 's'] },
	{ root: 'twat', suffixes: ['', 's'] },
	{ root: 'slut', suffixes: ['', 's'] },
	{ root: 'whore', suffixes: ['', 's'] },
	{ root: 'jackass', suffixes: ['', 'es'] },
	{ root: 'dumbass', suffixes: ['', 'es'] },
	{ root: 'wtf', suffixes: [''] },
	{ root: 'stfu', suffixes: [''] }
];

/** Cleed word list: Hinglish, Manglish, Tamil, Kannada and more. Whole words only. */
export const CLEED_WORDS = [
	'bhenchod',
	'behenchod',
	'benchod',
	'bhencho',
	'madarchod',
	'maderchod',
	'madarjaat',
	'chutiya',
	'chutiye',
	'chutiyapa',
	'chootiya',
	'chutia',
	'bhosdike',
	'bhosdika',
	'bhosda',
	'bhosadi',
	'gandu',
	'gaandu',
	'lauda',
	'laude',
	'lavda',
	'lavde',
	'lodu',
	'lund',
	'randi',
	'jhaatu',
	'jhatu',
	'chodu',
	'haramzade',
	'haramkhor',
	'bakchod',
	'bakchodi',
	'myre',
	'myru',
	'thayoli',
	'kunna',
	'pooru',
	'poorr',
	'punda',
	'pundai',
	'thevidiya',
	'thevdiya',
	'sunni',
	'boli',
	'soole',
	'sule'
];

const WORDS = new Set<string>([
	...ROOTS.flatMap((r) => r.suffixes.map((s) => r.root + s)),
	...CLEED_WORDS
]);
// 'boli' and 'sule'/'soole' are only swears in "boli maga" / "sule maga" (Kannada).
const NEEDS_NEXT: Record<string, string> = { boli: 'maga', sule: 'maga', soole: 'maga' };

const LEET: Record<string, string> = {
	'0': 'o',
	'1': 'i',
	'!': 'i',
	'|': 'i',
	'3': 'e',
	'4': 'a',
	'@': 'a',
	'5': 's',
	$: 's',
	'7': 't',
	'+': 't',
	'8': 'b',
	'9': 'g',
	'(': 'c'
};

type Ch = { c: string; at: number; len: number };

/** Lowercased, accent-free, l33t-mapped letters with their positions in the original string. */
function normalise(text: string): Ch[] {
	const out: Ch[] = [];
	let at = 0;
	for (const raw of text) {
		const len = raw.length;
		let c = raw.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
		if (c in LEET) c = LEET[c]!;
		if (c.length === 1 && /[a-z]/.test(c)) out.push({ c, at, len });
		else if (/\s/.test(raw)) out.push({ c: ' ', at, len });
		else if (/[.\-_*,]/.test(raw)) out.push({ c: '.', at, len });
		else out.push({ c: '#', at, len }); // other characters end a word
		at += len;
	}
	return out;
}

/**
 * Groups letters into words. A run of 3+ single letters split only by spaces, dots, dashes,
 * underscores, asterisks or commas joins into one word ("f u c k", "f.u.c.k").
 */
function words(chars: Ch[]): { letters: Ch[] }[] {
	const tokens: { letters: Ch[]; hardBefore: boolean }[] = [];
	let cur: Ch[] = [];
	let hard = true;
	let pendingHard = true;
	for (const ch of chars) {
		if (/[a-z]/.test(ch.c)) {
			if (!cur.length) hard = pendingHard;
			cur.push(ch);
			continue;
		}
		if (cur.length) tokens.push({ letters: cur, hardBefore: hard });
		cur = [];
		pendingHard = ch.c === '#';
	}
	if (cur.length) tokens.push({ letters: cur, hardBefore: hard });

	const result: { letters: Ch[] }[] = [];
	for (let i = 0; i < tokens.length;) {
		let j = i;
		while (
			j < tokens.length &&
			tokens[j]!.letters.length === 1 &&
			(j === i || !tokens[j]!.hardBefore)
		)
			j++;
		if (j - i >= 3) {
			result.push({ letters: tokens.slice(i, j).flatMap((t) => t.letters) });
			i = j;
		} else {
			result.push({ letters: tokens[i]!.letters });
			i++;
		}
	}
	return result;
}

const squeeze = (s: string) => s.replace(/(.)\1+/g, '$1');
const squeezedWords = new Map<string, string>();
for (const w of WORDS) squeezedWords.set(squeeze(w), w);

function isSwear(word: string): boolean {
	return WORDS.has(word) || squeezedWords.has(squeeze(word));
}

export type Span = { start: number; end: number };

/** Character spans (UTF-16 offsets, end exclusive) to mask, merged and sorted. */
export function swearSpans(
	text: string,
	extra: ReadonlySet<string> = new Set(),
	includeDefault = true
): Span[] {
	if (!text) return [];
	const list = words(normalise(text));
	const spans: Span[] = [];
	for (let i = 0; i < list.length; i++) {
		const letters = list[i]!.letters;
		const word = letters.map((l) => l.c).join('');
		if (!extra.has(word) && !(includeDefault && isSwear(word))) continue;
		const need = extra.has(word) ? undefined : NEEDS_NEXT[word];
		const first = letters[0]!;
		let last = letters[letters.length - 1]!;
		if (need) {
			const next = list[i + 1];
			if (!next || next.letters.map((l) => l.c).join('') !== need) continue;
			last = next.letters[next.letters.length - 1]!;
		}
		spans.push({ start: first.at, end: last.at + last.len });
	}
	return spans;
}

/** "fuck" → "f***": the first letter stays; letters become asterisks, spaces stay. */
export function maskWord(word: string): string {
	let first = true;
	let out = '';
	for (const ch of word) {
		if (/\s/.test(ch)) out += ch;
		else if (first) {
			out += ch;
			first = false;
		} else out += '*';
	}
	return out;
}

export function maskText(text: string, extra?: ReadonlySet<string>): string {
	const spans = swearSpans(text, extra);
	if (!spans.length) return text;
	let out = '';
	let at = 0;
	for (const s of spans) {
		out += text.slice(at, s.start) + maskWord(text.slice(s.start, s.end));
		at = s.end;
	}
	return out + text.slice(at);
}

/** Masks only the given words (the admin's slur list), whatever the member's masking setting. */
export function maskOnly(text: string, words: ReadonlySet<string>): string {
	if (!words.size) return text;
	const spans = swearSpans(text, words, false);
	if (!spans.length) return text;
	let out = '';
	let at = 0;
	for (const s of spans) {
		out += text.slice(at, s.start) + maskWord(text.slice(s.start, s.end));
		at = s.end;
	}
	return out + text.slice(at);
}

/**
 * A title, build name or one-liner as one viewer sees it: swears masked when masking is on, and
 * the admin's slurs always masked, as bodies are (blueprint: slurs aimed at people are always
 * masked, whatever the setting; 6·L5).
 */
export function maskLine(
	text: string,
	mask: boolean,
	lists?: { masked?: ReadonlySet<string>; always?: ReadonlySet<string> }
): string {
	return mask ? maskText(text, lists?.masked) : maskOnly(text, lists?.always ?? new Set());
}

export function hasSwears(text: string): boolean {
	return swearSpans(text).length > 0;
}
