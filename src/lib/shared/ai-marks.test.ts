import { describe, expect, it } from 'vitest';
import { AI_MARK_THRESHOLD, aiMarkView } from './ai-marks.ts';

const T = AI_MARK_THRESHOLD;

describe('aiMarkView', () => {
	it('shows nothing below the threshold, to anyone', () => {
		for (const viewer of ['public', 'author', 'mod'] as const)
			expect(aiMarkView(T - 1, 'confirmed', false, viewer).label).toBeNull();
	});

	it('keeps an unconfirmed label to the author and mods (feed cards use the public view)', () => {
		expect(aiMarkView(T, 'open', false, 'public')).toEqual({ label: null, pending: false });
		expect(aiMarkView(T, 'open', false, 'author')).toEqual({ label: 'ai_slop', pending: true });
		expect(aiMarkView(T, 'open', true, 'mod')).toEqual({ label: 'ai_needs_work', pending: true });
	});

	it('shows a confirmed label to everyone and a dismissed one to nobody', () => {
		expect(aiMarkView(T, 'confirmed', false, 'public')).toEqual({
			label: 'ai_slop',
			pending: false
		});
		for (const viewer of ['public', 'author', 'mod'] as const)
			expect(aiMarkView(T + 5, 'dismissed', false, viewer).label).toBeNull();
	});
});
