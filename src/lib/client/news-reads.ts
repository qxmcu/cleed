// News read state and the "Learn from what I read" tally (blueprint › For you). Read ids stay
// in this browser. The topic tally is sent once per browser session, and only for adults who
// turned learning on, so D1 sees at most one small write per session.
import { api } from './api.ts';

const READ_KEY = 'cleed.news.read';
const TALLY_KEY = 'cleed.news.tally';
const SYNCED_KEY = 'cleed.news.synced';
const READ_MAX = 300;

function readJson<T>(store: Storage, key: string, fallback: T): T {
	try {
		return (JSON.parse(store.getItem(key) ?? 'null') as T) ?? fallback;
	} catch {
		return fallback;
	}
}

export function readIds(): Set<string> {
	return new Set(readJson<string[]>(localStorage, READ_KEY, []));
}

export function markRead(id: string, topics: string[], learn: boolean) {
	const ids = [id, ...readJson<string[]>(localStorage, READ_KEY, []).filter((x) => x !== id)];
	localStorage.setItem(READ_KEY, JSON.stringify(ids.slice(0, READ_MAX)));
	if (learn) tally(topics);
}

export function tally(topics: string[]) {
	const t = readJson<Record<string, number>>(localStorage, TALLY_KEY, {});
	for (const topic of topics) t[topic] = Math.min(20, (t[topic] ?? 0) + 1);
	localStorage.setItem(TALLY_KEY, JSON.stringify(t));
}

/** Sends the tally saved so far, once per browser session. */
export async function syncOncePerSession(learn: boolean) {
	if (!learn) {
		localStorage.removeItem(TALLY_KEY);
		return;
	}
	if (sessionStorage.getItem(SYNCED_KEY)) return;
	const topics = readJson<Record<string, number>>(localStorage, TALLY_KEY, {});
	sessionStorage.setItem(SYNCED_KEY, '1');
	if (!Object.keys(topics).length) return;
	const res = await api('/news/reads', { body: { topics } });
	if (res.ok) localStorage.removeItem(TALLY_KEY);
}
