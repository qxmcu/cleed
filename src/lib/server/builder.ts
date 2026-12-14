// Builder tier: the automatic GitHub/GitLab check (Key user flow 4). A member qualifies with
// at least one public repo that is not a fork, not empty, and was pushed in the last 12 months.
import { outboundFetch } from './outbound.ts';
import type { Provider } from './auth/providers.ts';

export type Repo = {
	name: string;
	description: string | null;
	url: string;
	language: string | null;
	topics: string[];
	fork: boolean;
	empty: boolean;
	isPublic: boolean;
	pushedAt: number;
};

const YEAR_MS = 365 * 86_400_000;

export function qualifies(repo: Repo, now = Date.now()): boolean {
	return repo.isPublic && !repo.fork && !repo.empty && now - repo.pushedAt <= YEAR_MS;
}

export function passesBuilderCheck(repos: Repo[], now = Date.now()): boolean {
	return repos.some((r) => qualifies(r, now));
}

/** Public, non-fork repos: the ones offered for import at onboarding step 3. */
export function importable(repos: Repo[]): Repo[] {
	return repos.filter((r) => r.isPublic && !r.fork);
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const time = (v: unknown) => {
	const t = typeof v === 'string' ? Date.parse(v) : NaN;
	return Number.isFinite(t) ? t : 0;
};
const isHttps = (u: string | null): u is string =>
	!!u && /^https:\/\/(github\.com|gitlab\.com)\//.test(u);

export async function listRepos(
	env: Env,
	provider: Provider,
	token: string,
	providerUserId: string
): Promise<Repo[]> {
	const headers = { authorization: `Bearer ${token}`, accept: 'application/json' };
	if (provider === 'github') {
		const res = await outboundFetch(
			env,
			// `type` can't be combined with `visibility` (GitHub answers 422), so ask for owned public
			// repos with `affiliation` instead.
			'https://api.github.com/user/repos?affiliation=owner&visibility=public&sort=pushed&per_page=100',
			{ headers: { ...headers, 'x-github-api-version': '2022-11-28' } }
		);
		if (!res.ok) throw new Error(`github repos ${res.status}`);
		const list = (await res.json()) as Record<string, unknown>[];
		return (Array.isArray(list) ? list : []).flatMap((r) => {
			const url = str(r.html_url);
			const name = str(r.name);
			if (!name || !isHttps(url)) return [];
			return [
				{
					name,
					description: str(r.description),
					url,
					language: str(r.language),
					topics: Array.isArray(r.topics)
						? r.topics.filter((t): t is string => typeof t === 'string').slice(0, 10)
						: [],
					fork: r.fork === true,
					empty: r.size === 0,
					isPublic: r.private !== true && r.visibility !== 'private',
					pushedAt: time(r.pushed_at)
				}
			];
		});
	}
	if (provider === 'gitlab') {
		if (!/^\d+$/.test(providerUserId)) return [];
		const res = await outboundFetch(
			env,
			`https://gitlab.com/api/v4/users/${providerUserId}/projects?owned=true&visibility=public&order_by=last_activity_at&per_page=100`,
			{ headers }
		);
		if (!res.ok) throw new Error(`gitlab projects ${res.status}`);
		const list = (await res.json()) as Record<string, unknown>[];
		return (Array.isArray(list) ? list : []).flatMap((r) => {
			const url = str(r.web_url);
			const name = str(r.name);
			if (!name || !isHttps(url)) return [];
			return [
				{
					name,
					description: str(r.description),
					url,
					language: null,
					topics: Array.isArray(r.topics)
						? r.topics.filter((t): t is string => typeof t === 'string').slice(0, 10)
						: [],
					fork: !!r.forked_from_project,
					empty: r.empty_repo === true,
					isPublic: r.visibility === 'public',
					pushedAt: time(r.last_activity_at)
				}
			];
		});
	}
	return [];
}
