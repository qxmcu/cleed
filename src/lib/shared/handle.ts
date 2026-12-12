// Handle rules (build-spec › Onboarding step 1 and › Settings): 3–20 letters, numbers or
// underscore; reserved words are refused.
export const HANDLE_RE = /^[A-Za-z0-9_]{3,20}$/;
export const RESERVED_HANDLES = ['admin', 'mod', 'cleed', 'support', 'official'] as const;

export type HandleProblem = 'format' | 'reserved';

export function handleProblem(h: string): HandleProblem | null {
	if (!HANDLE_RE.test(h)) return 'format';
	if ((RESERVED_HANDLES as readonly string[]).includes(h.toLowerCase())) return 'reserved';
	return null;
}

/** A provider login turned into a valid handle suggestion, or '' when nothing usable is left. */
export function suggestHandle(raw: string | null | undefined): string {
	const h = (raw ?? '')
		.replace(/[^A-Za-z0-9_]/g, '_')
		.replace(/_+/g, '_')
		.slice(0, 20);
	return handleProblem(h) ? '' : h;
}
