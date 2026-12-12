// Age from birth month and year, worked out conservatively: as if born on the last day of
// that month (build-spec › Onboarding: "Nothing is stored before step 1 passes").
export type AgeBand = 'under14' | '14-17' | '18+';

export function parseBirthYm(v: unknown): { year: number; month: number } | null {
	if (typeof v !== 'string' || !/^\d{4}-\d{2}$/.test(v)) return null;
	const year = Number(v.slice(0, 4));
	const month = Number(v.slice(5, 7));
	if (month < 1 || month > 12 || year < 1900) return null;
	return { year, month };
}

/** Full years of age on `now` (IST calendar date), assuming the last day of the birth month. */
export function ageFromBirthYm(ym: { year: number; month: number }, now = Date.now()): number {
	const ist = new Date(now + 5.5 * 3_600_000);
	const y = ist.getUTCFullYear();
	const m = ist.getUTCMonth() + 1;
	const d = ist.getUTCDate();
	const lastDay = new Date(Date.UTC(ym.year, ym.month, 0)).getUTCDate();
	let age = y - ym.year;
	if (m < ym.month || (m === ym.month && d < lastDay)) age -= 1;
	return age;
}

export function ageBand(age: number): AgeBand {
	return age < 14 ? 'under14' : age < 18 ? '14-17' : '18+';
}
