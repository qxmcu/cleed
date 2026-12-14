// Top score (blueprint › Ranking): (Σ vote weights − 1) / (age in hours + 2)^1.5 × ragebait penalty.
// Computed hourly by the hot-scores job (cleed-cron), never per request.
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

/**
 * Controversial sort: posts with many votes split close to evenly rank highest.
 * (ups + downs) ^ (smaller / larger); 0 when a post has only one kind of vote.
 */
export function controversyScore(ups: number, downs: number): number {
	if (ups <= 0 || downs <= 0) return 0;
	return Math.pow(ups + downs, Math.min(ups, downs) / Math.max(ups, downs));
}
