// Build score (blueprint › Build score):
//   log2(1 + weighted upvotes) + (5 · site average + Σ r) / (5 + n)
// r is one review's rating (the mean of Idea, Design, Execution and Usefulness). Sums are kept
// ×4 (the plain sum of the four ratings) so the database stores integers.
export const PRIOR_WEIGHT = 5;
/** Prior when no review exists anywhere yet: the middle of the 1–5 scale. */
const EMPTY_SITE_AVERAGE = 3;

export type Ratings = { idea: number; design: number; execution: number; usefulness: number };
export type RatingSums = { sum4: number; n: number };

const finite = (v: number) => (Number.isFinite(v) ? v : 0);

export function reviewRating(r: Ratings): number {
	return (r.idea + r.design + r.execution + r.usefulness) / 4;
}

export function siteAverage(site: RatingSums): number {
	const n = Math.max(0, finite(site.n));
	return n > 0 ? finite(site.sum4) / 4 / n : EMPTY_SITE_AVERAGE;
}

export function bayesRating(build: RatingSums, site: RatingSums): number {
	const n = Math.max(0, finite(build.n));
	const sum = n > 0 ? finite(build.sum4) / 4 : 0;
	return (PRIOR_WEIGHT * siteAverage(site) + sum) / (PRIOR_WEIGHT + n);
}

export function buildScore(b: RatingSums & { upvotes: number }, site: RatingSums): number {
	return Math.log2(1 + Math.max(0, finite(b.upvotes))) + bayesRating(b, site);
}
