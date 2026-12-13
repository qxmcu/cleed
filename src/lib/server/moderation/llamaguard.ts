export const LLAMA_GUARD_MODEL = '@cf/meta/llama-guard-3-8b';

export const LLAMA_GUARD_CATEGORIES = {
	S1: 'violent_crimes',
	S2: 'non_violent_crimes',
	S3: 'sex_related_crimes',
	S4: 'child_sexual_exploitation',
	S5: 'defamation',
	S6: 'specialized_advice',
	S7: 'privacy',
	S8: 'intellectual_property',
	S9: 'indiscriminate_weapons',
	S10: 'hate',
	S11: 'self_harm',
	S12: 'sexual_content',
	S13: 'elections',
	S14: 'code_interpreter_abuse'
} as const;
type Code = keyof typeof LLAMA_GUARD_CATEGORIES;
const isCode = (c: string): c is Code => Object.hasOwn(LLAMA_GUARD_CATEGORIES, c);

export type GuardResult =
	{ ok: true; safe: boolean; labels: string[] } | { ok: false; reason: string };

/** Validates the model output: { safe, categories } or the raw "safe" / "unsafe\nS1,S10" text. */
export function parseGuardOutput(out: unknown): GuardResult {
	const response = (out as { response?: unknown } | null)?.response;
	if (response && typeof response === 'object') {
		const r = response as { safe?: unknown; categories?: unknown };
		if (typeof r.safe !== 'boolean') return { ok: false, reason: 'missing safe flag' };
		if (r.safe) return { ok: true, safe: true, labels: [] };
		if (
			!Array.isArray(r.categories) ||
			!r.categories.every((c) => typeof c === 'string' && isCode(c))
		) {
			return { ok: false, reason: 'unknown categories' };
		}
		return {
			ok: true,
			safe: false,
			labels: (r.categories as Code[]).map((c) => LLAMA_GUARD_CATEGORIES[c])
		};
	}
	if (typeof response === 'string') {
		const text = response.trim().toLowerCase();
		if (text === 'safe') return { ok: true, safe: true, labels: [] };
		const m = /^unsafe\s*\n?\s*((?:s\d{1,2}\s*,?\s*)+)$/.exec(text);
		if (!m) return { ok: false, reason: 'unparseable response' };
		const codes = m[1]!
			.split(/[\s,]+/)
			.filter(Boolean)
			.map((c) => c.toUpperCase());
		if (!codes.every(isCode)) return { ok: false, reason: 'unknown categories' };
		return {
			ok: true,
			safe: false,
			labels: (codes as Code[]).map((c) => LLAMA_GUARD_CATEGORIES[c])
		};
	}
	return { ok: false, reason: 'no response' };
}
