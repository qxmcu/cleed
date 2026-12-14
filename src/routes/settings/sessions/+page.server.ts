// Settings › Sessions (build-spec › Settings): where you're signed in, with Sign out per device
// and "Sign out everywhere else". The security emails link here.
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

type Session = {
	id: string;
	device: string | null;
	city: string | null;
	lastSeen: number;
	createdAt: number;
	current: boolean;
};

export const load: PageServerLoad = async ({ locals, fetch, depends }) => {
	if (!locals.me) redirect(303, '/signin?next=/settings/sessions');
	depends('app:sessions');
	const res = await fetch('/api/me/sessions');
	const body = res.ok ? ((await res.json()) as { sessions: Session[] }) : null;
	return { sessions: body?.sessions ?? [], failed: !body };
};
