// "AI slop" marks (docs/last-minute-add-ons.md, item 11). Members mark a post or build; the label
// shows to everyone only once AI_MARK_THRESHOLD members have marked it. For authors under 18 the
// option and label read "Used AI, needs improvement", with a be-kind tooltip. Marks never hide,
// rank down or remove anything; that stays with moderators.
export const AI_MARK_THRESHOLD = 15;
/** Accounts younger than this can't mark, to slow down brigading with new accounts. */
export const AI_MARK_MIN_ACCOUNT_MS = 7 * 86_400_000;

export type AiMarkLabel = 'ai_slop' | 'ai_needs_work';

export function aiMarkKind(authorMinor: boolean): AiMarkLabel {
	return authorMinor ? 'ai_needs_work' : 'ai_slop';
}

export function aiMarkLabel(count: number, authorMinor: boolean): AiMarkLabel | null {
	return count >= AI_MARK_THRESHOLD ? aiMarkKind(authorMinor) : null;
}

export const AI_MARK_ACTION: Record<AiMarkLabel, { on: string; off: string }> = {
	ai_slop: { on: 'Mark as AI slop', off: 'Remove AI slop mark' },
	ai_needs_work: { on: 'Mark as used AI, needs improvement', off: 'Remove needs-improvement mark' }
};
