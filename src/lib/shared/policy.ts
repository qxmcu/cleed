// Versions of the Terms and Privacy Notice (build-spec › Legal, checkpoints 1, 2 and 15).
// `current` is the version shown and recorded at sign-up; `required` is the oldest accepted
// version that still lets a member post. Raising `required` after a material change makes the
// blocking "Terms updated" dialog appear on the next visit; reading keeps working.
export const POLICY = {
	terms: { current: '1.2', required: '1.0', page: 'terms' },
	privacy_core: { current: '1.2', required: '1.0', page: 'privacy' }
} as const;

/** Compares dotted versions numerically: -1, 0 or 1. */
export function compareVersions(a: string, b: string): number {
	const pa = a.split('.').map(Number);
	const pb = b.split('.').map(Number);
	for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
		const d = (pa[i] ?? 0) - (pb[i] ?? 0);
		if (d) return d < 0 ? -1 : 1;
	}
	return 0;
}

/**
 * True when a member accepted an older Terms or Privacy version than the required one. A null
 * version (accounts seeded before versions were stored) is not blocked.
 */
export function policyOutdated(v: { termsVersion: string | null; privacyVersion: string | null }) {
	return (
		(v.termsVersion !== null && compareVersions(v.termsVersion, POLICY.terms.required) < 0) ||
		(v.privacyVersion !== null &&
			compareVersions(v.privacyVersion, POLICY.privacy_core.required) < 0)
	);
}

/** The 3-monthly rules reminder (Takedown deadlines table: "at least every 3 months"). */
export const RULES_REMINDER_MS = 90 * 86_400_000;
