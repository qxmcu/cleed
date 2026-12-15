// Data for the editor at /new and /edit/:id (build-spec › Editor). Permission checks repeat
// on the server when the post is saved; this only decides what the editor offers.
import { communityFlairs } from './content/community-flairs.ts';
import type { CommunityFlair } from '../shared/communities.ts';
import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from './db.ts';
import { asActor, buildPosting, masksSwears } from './permissions.ts';
import { latestConsent } from './consent.ts';
import { uploadsEnabled } from './media/store.ts';
import { mediaUrl } from './build-route.ts';
import { turnstileFor } from './turnstile.ts';
import { myHubs } from './content/hubs.ts';
import type { SessionUser } from './auth/session.ts';
import type { Flair } from '../shared/catalog.ts';
import type { PostType } from '../shared/post-rules.ts';
import type { NewsCardData, QuoteData } from '../shared/view-types.ts';
import {
	POST_COLUMNS,
	toQuote,
	type AuthorRow,
	type BuildBits,
	type PostRow
} from './content/view.ts';
import { attachedNews } from './news/feed.ts';

export type EditorDraft = {
	type: PostType;
	title: string;
	body: string;
	flair: Flair | '';
	communityId: string;
	/** The community's own post flair ('' until picked). */
	communityFlairId: string;
	alsoMain: boolean;
	isMature: boolean;
	aiAssisted: boolean;
	feedbackMode: string;
	link: string;
	hubId: string;
	/** The news item a discussion is about (Discuss on /news); '' when none. */
	newsItemId: string;
	/** The post or build a quote post quotes (Quote on a card); '' when none. */
	quoteOf: string;
	/** Images already on the post (edit only), so saving keeps them. */
	images?: { key: string; alt: string; ai: boolean; url: string }[];
	/** The build's current cover (edit only). */
	cover?: { key: string; url: string } | null;
	build: {
		name: string;
		oneLiner: string;
		status: string;
		links: Record<string, string>;
		stack: string[];
	};
};

export const emptyDraft = (type: PostType = 'post'): EditorDraft => ({
	type,
	title: '',
	body: '',
	flair:
		type === 'build'
			? 'show_and_tell'
			: type === 'discussion'
				? 'discussion'
				: type === 'devlog'
					? 'devlog'
					: '',
	communityId: '',
	communityFlairId: '',
	alsoMain: true,
	isMature: false,
	aiAssisted: false,
	feedbackMode: '',
	link: '',
	hubId: '',
	newsItemId: '',
	quoteOf: '',
	build: { name: '', oneLiner: '', status: 'wip', links: {}, stack: [] }
});

export async function loadEditor(me: SessionUser | null, url: URL, editId?: string) {
	if (!me) redirect(303, `/signin?next=${encodeURIComponent(url.pathname + url.search)}`);
	if (me.status !== 'active')
		error(403, { code: 'forbidden', message: 'Posting is paused on your account.' });
	const db = new Db(env.DB);
	const [actor, ack, hubs, communities] = await Promise.all([
		asActor(env, me),
		latestConsent(env, me.id, 'content_ack'),
		editId ? [] : myHubs(db, me),
		db.all<{
			id: string;
			slug: string;
			name: string;
			rules: string;
			flairs: string;
			ready: number;
		}>(
			`SELECT c.id, c.slug, c.name,
			        (SELECT json_group_array(json_object('title', r.title, 'text', r.text))
			           FROM (SELECT title, text FROM community_rules WHERE community_id = c.id ORDER BY position LIMIT 10) r) AS rules,
			        (SELECT json_group_array(json_object('id', f.id, 'name', f.name, 'color', f.color))
			           FROM (SELECT id, name, color FROM community_flairs INDEXED BY community_flairs_list
			                  WHERE community_id = c.id AND kind = 'post' ORDER BY position, id LIMIT 20) f) AS flairs,
			        ((m.rules_accepted_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM community_rules r WHERE r.community_id = c.id))
			          AND (c.user_flair_required = 0 OR m.user_flair_id IS NOT NULL)) AS ready
			   FROM community_members m JOIN communities c ON c.id = m.community_id
			  WHERE m.user_id = ? AND c.archived = 0 LIMIT 50`,
			me.id
		)
	]);

	let draft: EditorDraft;
	let editFlairs: CommunityFlair[] = [];
	let news: NewsCardData | null = null;
	let quote: QuoteData | null = null;
	if (editId) {
		const p = await db.first<{
			author_id: string;
			type: PostType;
			title: string | null;
			body: string;
			flair: Flair;
			community_id: string | null;
			community_flair_id: string | null;
			also_main: number;
			is_mature: number;
			ai_assisted: number;
			feedback_mode: string | null;
			link_url: string | null;
			status: string;
			images: string | null;
			cover_key: string | null;
			name: string | null;
			one_liner: string | null;
			build_status: string | null;
			links: string | null;
			stack: string | null;
		}>(
			`SELECT p.author_id, p.type, p.title, p.body, p.flair, p.community_id, p.community_flair_id, p.also_main, p.is_mature,
			        p.ai_assisted, p.feedback_mode, p.link_url, p.status, p.images, b.cover_key,
			        b.name, b.one_liner, b.build_status, b.links, b.stack
			   FROM posts p LEFT JOIN builds b ON b.post_id = p.id WHERE p.id = ?`,
			editId
		);
		if (!p || p.status === 'deleted' || p.status === 'removed')
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		if (p.author_id !== me.id)
			error(403, { code: 'forbidden', message: 'Only the author can edit this post.' });
		// The post's community flairs, so an edit can switch to another (or pick one on an older post).
		if (p.community_id) editFlairs = (await communityFlairs(db, p.community_id)).post;
		const json = <T>(s: string | null, d: T): T => {
			try {
				return s ? (JSON.parse(s) as T) : d;
			} catch {
				return d;
			}
		};
		draft = {
			type: p.type,
			title: p.title ?? '',
			body: p.body,
			flair: p.flair,
			communityId: p.community_id ?? '',
			communityFlairId: p.community_flair_id ?? '',
			alsoMain: p.also_main === 1,
			isMature: p.is_mature === 1,
			aiAssisted: p.ai_assisted === 1,
			feedbackMode: p.feedback_mode ?? '',
			link: p.link_url ?? '',
			hubId: '',
			newsItemId: '',
			quoteOf: '',
			images: uploadsEnabled(env)
				? json<{ key: string; alt: string; ai: boolean }[]>(p.images, []).flatMap((i) => {
						const url = mediaUrl(i.key);
						return url ? [{ key: i.key, alt: i.alt, ai: i.ai === true, url }] : [];
					})
				: [],
			cover: (() => {
				const url = uploadsEnabled(env) ? mediaUrl(p.cover_key) : null;
				return url && p.cover_key ? { key: p.cover_key, url } : null;
			})(),
			build: {
				name: p.name ?? '',
				oneLiner: p.one_liner ?? '',
				status: p.build_status ?? 'wip',
				links: json(p.links, {}),
				stack: json(p.stack, [])
			}
		};
	} else {
		const t = url.searchParams.get('type');
		draft = emptyDraft(t === 'discussion' || t === 'devlog' || t === 'build' ? t : 'post');
		// "New devlog" on a hub page opens the editor with that hub picked.
		const hub = url.searchParams.get('hub');
		if (hub && hubs.some((h) => h.id === hub)) draft.hubId = hub;
		// "Post in <community>" on a community page.
		const community = url.searchParams.get('community');
		if (community && communities.some((c) => c.id === community)) draft.communityId = community;
		// Discuss on a news item: a Discussion with the news card attached.
		const newsId = url.searchParams.get('news');
		if (newsId && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(newsId)) {
			news = await attachedNews(db, newsId);
			if (news) {
				draft = emptyDraft('discussion');
				draft.newsItemId = news.id;
			}
		}
		// Quote on a post or build: a post with the quoted card attached.
		const quoteId = url.searchParams.get('quote');
		if (quoteId && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(quoteId)) {
			quote = await quotePreview(db, me, quoteId);
			if (quote && !quote.gone) draft.quoteOf = quoteId;
		}
	}

	return {
		editId: editId ?? null,
		draft,
		news,
		quote,
		communities: communities.map((c) => {
			let rules: { title: string; text: string }[] = [];
			try {
				rules = JSON.parse(c.rules) as typeof rules;
			} catch {
				rules = [];
			}
			let flairs: CommunityFlair[];
			try {
				flairs = (JSON.parse(c.flairs) as CommunityFlair[]).filter((f) => !!f?.id);
			} catch {
				flairs = [];
			}
			// ready: joined on the community's terms (rules accepted, required flair picked).
			return { id: c.id, slug: c.slug, name: c.name, rules, flairs, ready: c.ready === 1 };
		}),
		editFlairs,
		hubs,
		buildMode: buildPosting(actor),
		adult: me.ageBand === '18+',
		needsAck: !ack || ack.action !== 'given',
		firstPost: me.postCount === 0,
		humanCheck: editId ? null : turnstileFor(env, me),
		uploadsEnabled: uploadsEnabled(env)
	};
}

/** The quoted card the editor shows above the body (live, visible, not a plain repost). */
async function quotePreview(db: Db, me: SessionUser, id: string): Promise<QuoteData | null> {
	const q = await db.first<PostRow & { visibility: string | null }>(
		`SELECT ${POST_COLUMNS}, (SELECT visibility FROM communities c WHERE c.id = p.community_id) AS visibility
		   FROM posts p WHERE p.id = ?`,
		id
	);
	if (!q || q.repost || q.visibility === 'private') return null;
	if (q.is_mature && me.ageBand !== '18+') return null;
	const [author, build] = await Promise.all([
		db.first<AuthorRow>(
			'SELECT id, handle, display_name, status, is_builder, role, age_band FROM users WHERE id = ?',
			q.author_id
		),
		q.type === 'build'
			? db.first<BuildBits>(
					'SELECT post_id, name, one_liner, feedback_count FROM builds WHERE post_id = ?',
					q.id
				)
			: null
	]);
	return toQuote(q, author ?? undefined, { mask: masksSwears(me) }, build ?? undefined);
}
