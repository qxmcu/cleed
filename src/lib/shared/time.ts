// India Standard Time helpers (Cleed's daily limits and schedules run on IST).
export const IST_OFFSET_MS = 330 * 60_000;

/** The IST calendar day, e.g. "2026-12-13". */
export const istDay = (now: number) => new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10);
