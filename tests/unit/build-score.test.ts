// Build score (blueprint › Build score): log2(1 + weighted upvotes) + a Bayesian average rating
// that starts at the site average and moves toward the build's own ratings as reviews come in.
import { describe, expect, it } from 'vitest';
import { bayesRating, buildScore, PRIOR_WEIGHT, reviewRating } from '#lib/shared/build-score.ts';
import { craftRank, marksFor } from '#lib/shared/progression.ts';

const site = { sum4: 4 * 3.5 * 100, n: 100 }; // site average 3.5 over 100 reviews

describe('build score', () => {
	it('a review rating is the mean of its four 1–5 ratings', () => {
		expect(reviewRating({ idea: 5, design: 4, execution: 3, usefulness: 4 })).toBe(4);
	});

	it('with no reviews the rating part is the site average', () => {
		expect(bayesRating({ sum4: 0, n: 0 }, site)).toBeCloseTo(3.5);
		expect(buildScore({ upvotes: 0, sum4: 0, n: 0 }, site)).toBeCloseTo(3.5);
	});

	it('with no reviews anywhere the prior is the middle of the scale', () => {
		expect(bayesRating({ sum4: 0, n: 0 }, { sum4: 0, n: 0 })).toBe(3);
	});

	it('one glowing review does not beat twenty solid ones', () => {
		const one = bayesRating({ sum4: 20, n: 1 }, site); // a single 5/5
		const twenty = bayesRating({ sum4: 4 * 4.5 * 20, n: 20 }, site); // twenty 4.5s
		expect(one).toBeCloseTo((5 * 3.5 + 5) / 6);
		expect(twenty).toBeGreaterThan(one);
	});

	it('the rating part tends to the build’s own average as reviews pile up', () => {
		const many = bayesRating({ sum4: 4 * 2 * 10_000, n: 10_000 }, site);
		expect(many).toBeCloseTo(2, 2);
	});

	it('adds log2(1 + weighted upvotes), ignoring a negative total', () => {
		expect(buildScore({ upvotes: 7, sum4: 0, n: 0 }, site)).toBeCloseTo(3 + 3.5);
		expect(buildScore({ upvotes: -4, sum4: 0, n: 0 }, site)).toBeCloseTo(3.5);
	});

	it('uses a prior weight of 5 reviews, as in the formula', () => {
		expect(PRIOR_WEIGHT).toBe(5);
	});

	it('survives bad inputs without NaN', () => {
		const s = buildScore({ upvotes: Number.NaN, sum4: Number.NaN, n: -1 }, { sum4: 0, n: 0 });
		expect(Number.isFinite(s)).toBe(true);
	});
});

describe('Craft rank and Marks (src/lib/shared/progression.ts)', () => {
	it('needs both thresholds, so posts or reviews alone can’t climb', () => {
		expect(craftRank({ builds: 0, helpful: 0 })).toBe('apprentice');
		expect(craftRank({ builds: 1, helpful: 1 })).toBe('apprentice');
		expect(craftRank({ builds: 1, helpful: 2 })).toBe('maker');
		expect(craftRank({ builds: 100, helpful: 2 })).toBe('maker');
		expect(craftRank({ builds: 5, helpful: 10 })).toBe('craftsperson');
		expect(craftRank({ builds: 15, helpful: 40 })).toBe('master');
	});

	it('awards ship and review Marks from counters', () => {
		expect(marksFor({ builds: 0, helpful: 0 })).toEqual([]);
		expect(marksFor({ builds: 5, helpful: 10 })).toEqual([
			'first_ship',
			'five_ships',
			'helpful_critic'
		]);
		expect(marksFor({ builds: 10, helpful: 50 })).toContain('mentor');
	});
});
