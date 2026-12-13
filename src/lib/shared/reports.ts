// Report reasons (approved 12 Dec 2026; build-spec › Report dialog).
export const REPORT_REASONS = [
	{ id: 'spam', label: 'Spam or scam' },
	{ id: 'attack', label: 'Attacks a person' },
	{ id: 'harassment', label: 'Harassment or threats' },
	{ id: 'sexual', label: 'Sexual content' },
	{ id: 'self_harm', label: 'Self-harm' },
	{ id: 'doxxing', label: 'Personal info (doxxing)' },
	{ id: 'malware', label: 'Malware or phishing' },
	{ id: 'impersonation', label: 'Impersonation' },
	{ id: 'grooming', label: 'Unsafe contact with a teen' },
	{ id: 'fake_role', label: 'Fake role or impersonation' },
	{ id: 'community_rule', label: 'Breaks community rule' },
	{ id: 'other', label: 'Something else' }
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['id'];
