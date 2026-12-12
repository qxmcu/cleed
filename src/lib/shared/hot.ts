// Top score (blueprint › Ranking): (Σ vote weights − 1) / (age in hours + 2)^1.5 × ragebait penalty.
// Computed hourly by GitHub Actions (scripts/hot-scores.ts), never per request.
export type HotInput = {
	weightSum: number;
	createdAt: number;
	comments: number;
	votes: number;
	openReports: number;
};

export function ragebaitPenalty(p: Pick<HotInput, 'comments' | 'votes' | 'openReports'>): number {
	return p.openReports > 0 && p.comments >= 3 * Math.max(p.votes, 1) && p.comments > p.votes
		? 0.5
		: 1;
}

export function hotScore(p: HotInput, now = Date.now()): number {
	const ageHours = Math.max(0, (now - p.createdAt) / 3_600_000);
	return ((p.weightSum - 1) / Math.pow(ageHours + 2, 1.5)) * ragebaitPenalty(p);
}
