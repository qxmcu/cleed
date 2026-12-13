// Plain reposts (docs/last-minute-add-ons.md, item 3). A repost is a post row with repost = 1,
// no body and listed = 0: followers see it in Following, and it never shows in Latest or Top.
// One live repost per member per post or news item (partial unique indexes in migration 0011).
// Quote posts go through createPost with quoteOf instead.
import { ApiError, errors } from '../errors.ts';
import type { Actor } from '../permissions.ts';
import { ulid } from '../../shared/ulid.ts';
import { notify } from '../notify/notify.ts';
import { checkQuotable, postUrl } from './posts.ts';

export type RepostTarget = { kind: 'post' | 'news'; id: string };

export async function setRepost(
	env: Env,
	me: Actor,
	target: RepostTarget,
	on: boolean,
	now = Date.now()
): Promise<{ reposted: boolean; count: number }> {
	const column = target.kind === 'post' ? 'quote_of' : 'news_item_id';
	const existing = await env.DB.prepare(
		`SELECT id FROM posts WHERE author_id = ? AND ${column} = ? AND repost = 1 AND status = 'live'`
	)
		.bind(me.id, target.id)
		.first<{ id: string }>();

	if (!on) {
		if (existing) {
			const counter =
				target.kind === 'post'
					? env.DB.prepare(
							'UPDATE posts SET repost_count = max(0, repost_count - 1) WHERE id = ?'
						).bind(target.id)
					: env.DB.prepare(
							'UPDATE news_items SET repost_count = max(0, repost_count - 1) WHERE id = ?'
						).bind(target.id);
			await env.DB.batch([
				env.DB.prepare("UPDATE posts SET status = 'deleted' WHERE id = ?").bind(existing.id),
				counter
			]);
		}
		return { reposted: false, count: await repostCount(env, target) };
	}
	if (existing) return { reposted: true, count: await repostCount(env, target) };

	let flair = 'news';
	let mature = 0;
	let author: string | null = null;
	let slug = 'repost';
	let type = 'post';
	if (target.kind === 'post') {
		const t = await checkQuotable(env, me, target.id);
		const row = await env.DB.prepare('SELECT flair, slug, type FROM posts WHERE id = ?')
			.bind(target.id)
			.first<{ flair: string; slug: string; type: string }>();
		flair = row!.flair;
		slug = row!.slug;
		type = row!.type;
		mature = t.is_mature;
		author = t.author_id;
		if (author === me.id) throw new ApiError(400, 'repost_own', 'You can’t repost your own post.');
	} else {
		const news = await env.DB.prepare('SELECT 1 FROM news_items WHERE id = ?')
			.bind(target.id)
			.first();
		if (!news) throw errors.notFound();
	}
	const id = ulid(now);
	const counter =
		target.kind === 'post'
			? env.DB.prepare('UPDATE posts SET repost_count = repost_count + 1 WHERE id = ?').bind(
					target.id
				)
			: env.DB.prepare('UPDATE news_items SET repost_count = repost_count + 1 WHERE id = ?').bind(
					target.id
				);
	try {
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO posts (id, author_id, type, body, flair, status, last_activity_at, created_at, listed,
				                    repost, ${column}, is_mature, slug)
				 VALUES (?, ?, 'post', '', ?, 'live', ?, ?, 0, 1, ?, ?, 'repost')`
			).bind(id, me.id, flair, now, now, target.id, mature),
			counter
		]);
	} catch (err) {
		// A double tap raced the unique index: the first repost stands.
		if (!String(err).includes('UNIQUE')) throw err;
	}
	if (author)
		await notify(env, {
			userId: author,
			type: 'repost',
			actorId: me.id,
			target: `post:${target.id}`,
			groupKey: `repost:${target.id}`,
			text: `${me.displayName} reposted your post`,
			url: postUrl({ id: target.id, slug, type })
		}).catch(() => {});
	return { reposted: true, count: await repostCount(env, target) };
}

async function repostCount(env: Env, target: RepostTarget): Promise<number> {
	const row = await env.DB.prepare(
		`SELECT repost_count AS n FROM ${target.kind === 'post' ? 'posts' : 'news_items'} WHERE id = ?`
	)
		.bind(target.id)
		.first<{ n: number }>();
	return row?.n ?? 0;
}
