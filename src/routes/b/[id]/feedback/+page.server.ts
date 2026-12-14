// All feedback for a build (build-spec › Feedback form › All feedback page): sort by Most helpful,
// Newest or Lowest rating; filter by rating; 25 per page with keyset paging.
import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import {
	FEEDBACK_SORTS,
	feedbackSummary,
	listFeedback,
	type FeedbackSort
} from '#lib/server/content/feedback.ts';
import { postUrl } from '#lib/server/content/posts.ts';
import { visiblePostSql } from '#lib/server/content/visibility.ts';
import { ApiError } from '#lib/server/errors.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url, locals }) => {
	if (!/^[0-9A-Z]{26}$/.test(params.id))
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	const db = new Db(env.DB);
	const me = locals.me;
	// The author always sees their own; everyone else only when the build is visible to them
	// (live, not Mature for teens and signed-out visitors, not in a private community they aren't in).
	const vis = visiblePostSql(me);
	const b = await db.first<{
		id: string;
		slug: string;
		type: string;
		author_id: string;
		name: string;
	}>(
		`SELECT p.id, p.slug, p.type, p.author_id, b.name FROM posts p JOIN builds b ON b.post_id = p.id
		  WHERE p.id = ? AND (p.author_id = ? OR (${vis.sql}))`,
		params.id,
		me?.id ?? '',
		...vis.params
	);
	if (!b) error(404, { code: 'not_found', message: 'This page wandered off.' });
	const s = url.searchParams.get('sort');
	const sort: FeedbackSort = (FEEDBACK_SORTS as readonly string[]).includes(s ?? '')
		? (s as FeedbackSort)
		: 'helpful';
	const r = Number(url.searchParams.get('rating'));
	const rating = Number.isInteger(r) && r >= 1 && r <= 5 ? r : null;
	const [summary, list] = await Promise.all([
		feedbackSummary(db, me, b.id, b.author_id),
		listFeedback(db, me, b.id, { sort, rating, cursor: null }).catch((e: unknown) => {
			// listFeedback throws ApiError; inside a page load it must become a SvelteKit error,
			// not a 500 (M16).
			if (e instanceof ApiError) error(e.status, { code: e.code, message: e.message });
			throw e;
		})
	]);
	return {
		build: { id: b.id, name: b.name, url: postUrl(b) },
		isAuthor: me?.id === b.author_id,
		signedIn: !!me,
		sort,
		rating,
		summary,
		...list
	};
};
