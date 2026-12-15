// /features lists every feature once: no title or line repeats, in a group or across groups.
import { describe, expect, it } from 'vitest';
import { FEATURE_GROUPS } from '#lib/components/landing/content.ts';

describe('features page content', () => {
	it('has the five groups in order', () => {
		expect(FEATURE_GROUPS.map((g) => g.title)).toEqual([
			'Build and share',
			'People and careers',
			'Talk',
			'Stay in the loop',
			'Safety and control'
		]);
	});

	it('never repeats a feature title or line', () => {
		const all = FEATURE_GROUPS.flatMap((g) => g.features);
		const titles = all.map((f) => f.title.toLowerCase());
		const texts = all.map((f) => f.text.toLowerCase());
		expect(new Set(titles).size).toBe(titles.length);
		expect(new Set(texts).size).toBe(texts.length);
	});

	it('keeps the copy rules: one line each, no em dashes, no filler words', () => {
		for (const f of FEATURE_GROUPS.flatMap((g) => g.features)) {
			expect(f.text).not.toMatch(/—/);
			expect(f.title).not.toMatch(/—/);
			expect(f.text).not.toMatch(
				/\b(seamless|unlock|elevate|empower|effortless|journey|supercharge)/i
			);
			expect(f.text.length).toBeLessThanOrEqual(120);
		}
	});
});
