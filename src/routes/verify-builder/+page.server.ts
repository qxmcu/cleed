// /verify-builder (build-spec › Key user flow 4): GitHub/GitLab re-check, bio code, personal
// site tag, or the manual queue. Members only.
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

type Status = {
	isBuilder: boolean;
	request: { status: string; postId: string | null; createdAt: number } | null;
	checks: {
		id: string;
		method: 'behance' | 'dribbble' | 'itchio' | 'site';
		targetUrl: string;
		code: string;
		status: 'pending' | 'passed' | 'failed';
		detail: string | null;
		createdAt: number;
	}[];
};

export const load: PageServerLoad = async ({ locals, fetch, url }) => {
	if (!locals.me) redirect(303, '/signin?next=/verify-builder');
	const res = await fetch('/api/builder/status');
	return {
		status: res.ok ? ((await res.json()) as Status) : null,
		checked: url.searchParams.get('checked'),
		passed: url.searchParams.get('builder') === '1',
		error: url.searchParams.get('error')
	};
};
