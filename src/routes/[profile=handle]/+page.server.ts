// Portfolio profile (build-spec › Portfolio profile). The active tab's first page loads on the
// server; later pages come from /api/users/:handle/*.
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import {
	PROFILE_TABS,
	findProfile,
	loadProfile,
	profileBuilds,
	profileFeedback,
	profilePosts,
	type ProfileTab
} from '#lib/server/content/profile.ts';
import { loadCareer } from '#lib/server/content/career.ts';
import { messageTarget } from '#lib/server/dm/service.ts';
import { avatarUrl } from '#lib/server/media/serve.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, locals }) => {
	const handle = params.profile.slice(1);
	const db = new Db(env.DB);
	const me = locals.me;
	const found = await findProfile(db, handle);
	if (!found) error(404, { code: 'not_found', message: 'This page wandered off.' });
	if ('redirect' in found) redirect(301, `/@${found.redirect}${url.search}`);
	const u = found.user;
	if (u.handle !== handle) redirect(301, `/@${u.handle}${url.search}`);
	// Members in cool-off show a "suspended until" view (decided 14 Dec 2026), not a 404.
	if (u.status !== 'active' && u.status !== 'banned' && u.status !== 'cooloff' && me?.id !== u.id)
		error(404, { code: 'not_found', message: 'This page wandered off.' });

	const page = await loadProfile(db, me, u);
	const t = url.searchParams.get('tab');
	const tab: ProfileTab = (PROFILE_TABS as readonly string[]).includes(t ?? '')
		? (t as ProfileTab)
		: 'builds';
	const sort = url.searchParams.get('sort') === 'newest' ? 'newest' : 'score';
	const hidden = page.profile.suspended || page.blocked;
	const prefs = JSON.parse(u.prefs || '{}') as Record<string, unknown>;
	const [builds, posts, feedback, career, message] = await Promise.all([
		!hidden && tab === 'builds' ? profileBuilds(db, me, u, sort, null) : null,
		!hidden && tab === 'posts' ? profilePosts(db, me, u.id, null) : null,
		!hidden && tab === 'feedback' ? profileFeedback(db, me, u.id, null) : null,
		// Career and Skills tabs, and the own profile's print-only PDF (Public sections only).
		!hidden && (tab === 'career' || tab === 'skills' || page.own)
			? loadCareer(db, me, { id: u.id, prefs })
			: null,
		// The Message button shows only when the DM rules allow it (never on a teen's profile for an
		// adult who isn't their Trusted colleague).
		!hidden && me && !page.own
			? messageTarget(db, me, { id: u.id, status: u.status, age_band: u.age_band })
			: null
	]);
	if (env.APP_ENV === 'development') console.log(`[rows_read] profile ${db.rowsRead}`);
	return {
		...page,
		avatarUrl: page.profile.suspended ? null : avatarUrl(env, page.profile.avatarKey),
		tab,
		sort,
		builds,
		posts,
		feedback,
		career,
		signedIn: !!me,
		message,
		// Own profile: every build for the Customise sheet's featured picker.
		ownBuilds:
			page.own && tab !== 'builds' ? (await profileBuilds(db, me, u, 'newest', null)).items : null
	};
};
