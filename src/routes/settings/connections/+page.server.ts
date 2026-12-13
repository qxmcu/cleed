// Settings › Connections: Telegram and Discord state from the notify-settings payload, and
// the GitHub/GitLab repo re-import (build-spec › Settings › Connections).
import type { NotifySettings } from '../notifications/+page.server.ts';
import type { PageServerLoad } from './$types';

export type RepoList = {
	provider: string;
	isBuilder: boolean;
	needsAck: boolean;
	repos: {
		name: string;
		description: string | null;
		language: string | null;
		url: string;
		imported: boolean;
	}[];
};

export const load: PageServerLoad = async ({ fetch, url }) => {
	const [res, repoRes] = await Promise.all([
		fetch('/api/me/notify-settings'),
		fetch('/api/me/repos')
	]);
	const s = res.ok ? ((await res.json()) as NotifySettings) : null;
	return {
		connected: s ? { telegram: s.telegram, discord: s.discord } : null,
		// The repo list exists for 30 minutes after "Check my repos".
		repos: repoRes.ok ? ((await repoRes.json()) as RepoList) : null,
		repoError: url.searchParams.get('error')
	};
};
