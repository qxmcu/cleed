// Build discovery (docs/last-minute-add-ons.md, item 10): members list builds they already
// posted, with a tagline, a short description, repo and live links and a small square logo.
// Members upvote listings; leaderboards rank the listings made today, this week, this month and
// of all time. Pages are 25 listings, keyset by (upvotes, listed_at, post_id).
import { ApiError, errors } from '../errors.ts';
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { canSeeMature, isAdmin } from '../permissions.ts';
import { postUrl } from './posts.ts';
import {
	DISCOVER_DAILY_LISTINGS,
	DISCOVER_DESCRIPTION_MAX,
	DISCOVER_LOGO_MAX,
	DISCOVER_LOGO_MIN,
	DISCOVER_TAGLINE_MAX,
	DISCOVER_VOTE_MIN_ACCOUNT_MS,
	periodStart,
	type DiscoverPeriod
} from '../../shared/discover.ts';
import { uploadsEnabled } from '../media/store.ts';
import { checkListing } from './discover-ai.ts';

export const DISCOVER_PAGE = 25;

export type DiscoverItem = {
	id: string;
	rank: number;
	name: string;
	tagline: string;
	description: string;
	url: string;
	logo: string | null;
	repoUrl: string | null;
	liveUrl: string | null;
	upvotes: number;
	upvoted: boolean;
	mine: boolean;
	author: { handle: string; displayName: string };
	listedAt: number;
	/** The AI estimate, 1–10, or null when the AI couldn't check the listing. */
	aiScore: number | null;
};

type Row = {
	post_id: string;
	tagline: string;
	description: string;
	logo_r2: string | null;
	repo_url: string | null;
	live_url: string | null;
	upvotes: number;
	listed_at: number;
	ai_score: number | null;
	author_id: string;
	name: string;
	slug: string;
	type: string;
	handle: string;
	display_name: string;
};

const mediaUrl = (env: Env, key: string | null) =>
	key && env.MEDIA_ORIGIN ? `${env.MEDIA_ORIGIN.replace(/\/$/, '')}/${key}` : null;

function parseCursor(raw: string | null) {
	const m = raw ? /^(\d+)\.(\d+)\.([0-9A-Z]{26})\.(\d+)$/.exec(raw) : null;
	return m ? { up: Number(m[1]), at: Number(m[2]), id: m[3]!, rank: Number(m[4]) } : null;
}

export async function listDiscover(
	env: Env,
	db: Db,
	me: SessionUser | null,
	opts: { period: DiscoverPeriod; cursor: string | null },
	now = Date.now()
): Promise<{ items: DiscoverItem[]; nextCursor: string | null }> {
	const since = periodStart(opts.period, now);
	const c = parseCursor(opts.cursor);
	const byNew = opts.period === 'new';
	const keyset = c
		? byNew
			? 'AND (d.listed_at < ? OR (d.listed_at = ? AND d.post_id < ?))'
			: `AND (d.upvotes < ? OR (d.upvotes = ? AND (d.listed_at < ? OR (d.listed_at = ? AND d.post_id < ?))))`
		: '';
	const keyArgs = c ? (byNew ? [c.at, c.at, c.id] : [c.up, c.up, c.at, c.at, c.id]) : [];
	// Mature builds stay hidden from people who can't see Mature; blocked authors are left out.
	const rows = await db.all<Row>(
		`SELECT d.post_id, d.tagline, d.description, m.r2_key AS logo_r2, d.repo_url, d.live_url,
		        d.upvotes, d.listed_at, d.ai_score, d.author_id, b.name, p.slug, p.type, u.handle,
		        u.display_name
		   FROM discover_listings d INDEXED BY ${byNew || since ? 'discover_listed' : 'discover_top'}
		   JOIN posts p ON p.id = d.post_id
		   JOIN builds b ON b.post_id = d.post_id
		   JOIN users u ON u.id = d.author_id
		   LEFT JOIN media m ON m.sha256 = d.logo_key
		  WHERE d.removed = 0 AND d.listed_at >= ? AND p.status = 'live'
		    ${canSeeMature(me) ? '' : 'AND p.is_mature = 0'}
		    ${me ? 'AND NOT EXISTS (SELECT 1 FROM blocks k WHERE (k.user_id = ? AND k.blocked_id = d.author_id) OR (k.user_id = d.author_id AND k.blocked_id = ?))' : ''}
		    ${keyset}
		  ORDER BY ${byNew ? 'd.listed_at DESC, d.post_id DESC' : 'd.upvotes DESC, d.listed_at DESC, d.post_id DESC'}
		  LIMIT ?`,
		since,
		...(me ? [me.id, me.id] : []),
		...keyArgs,
		DISCOVER_PAGE + 1
	);
	const page = rows.slice(0, DISCOVER_PAGE);
	const voted = new Set<string>();
	if (me && page.length) {
		const mine = await db.all<{ post_id: string }>(
			`SELECT post_id FROM discover_votes WHERE user_id = ? AND post_id IN (${page.map(() => '?').join(',')})`,
			me.id,
			...page.map((r) => r.post_id)
		);
		for (const v of mine) voted.add(v.post_id);
	}
	const start = c?.rank ?? 0;
	const items = page.map((r, i) => ({
		id: r.post_id,
		rank: start + i + 1,
		name: r.name,
		tagline: r.tagline,
		description: r.description,
		url: postUrl({ id: r.post_id, slug: r.slug, type: r.type }),
		logo: mediaUrl(env, r.logo_r2),
		repoUrl: r.repo_url,
		liveUrl: r.live_url,
		upvotes: r.upvotes,
		upvoted: voted.has(r.post_id),
		mine: me?.id === r.author_id,
		author: { handle: r.handle, displayName: r.display_name },
		listedAt: r.listed_at,
		aiScore: r.ai_score
	}));
	const last = page.at(-1);
	return {
		items,
		nextCursor:
			rows.length > DISCOVER_PAGE && last
				? `${last.upvotes}.${last.listed_at}.${last.post_id}.${start + page.length}`
				: null
	};
}

const isHttps = (v: string) => {
	try {
		const u = new URL(v);
		return u.protocol === 'https:' && !u.username && !u.password;
	} catch {
		return false;
	}
};
const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);

function optionalUrl(v: unknown, label: string): string | null {
	if (v === undefined || v === null || v === '') return null;
	if (typeof v !== 'string' || v.length > 500 || !isHttps(v.trim()))
		throw fail('discover_link', `${label} must start with https://`);
	return v.trim();
}

/** The member's builds they can list (newest first, at most 50). */
export async function myListableBuilds(db: Db, me: SessionUser) {
	return db.all<{ id: string; name: string; one_liner: string; listed: number }>(
		`SELECT p.id, b.name, b.one_liner,
		        EXISTS (SELECT 1 FROM discover_listings d WHERE d.post_id = p.id AND d.removed = 0) AS listed
		   FROM posts p INDEXED BY posts_author_created JOIN builds b ON b.post_id = p.id
		  WHERE p.author_id = ? AND p.type = 'build' AND p.status = 'live'
		  ORDER BY p.created_at DESC LIMIT 50`,
		me.id
	);
}

/** The build's details used to start a listing, or its current listing. */
export async function listingDraft(db: Db, me: SessionUser, postId: string) {
	const row = await db.first<{
		author_id: string;
		name: string;
		one_liner: string;
		links: string;
		tagline: string | null;
		description: string | null;
		logo_key: string | null;
		repo_url: string | null;
		live_url: string | null;
		removed: number | null;
		ai_score: number | null;
		ai_reason: string | null;
		slug: string;
		type: string;
	}>(
		`SELECT p.author_id, b.name, b.one_liner, b.links, d.tagline, d.description, d.logo_key,
		        d.repo_url, d.live_url, d.removed, d.ai_score, d.ai_reason, p.slug, p.type
		   FROM posts p JOIN builds b ON b.post_id = p.id
		   LEFT JOIN discover_listings d ON d.post_id = p.id
		  WHERE p.id = ? AND p.status = 'live'`,
		postId
	);
	if (!row || row.author_id !== me.id) return null;
	const links = JSON.parse(row.links) as { repo?: string; live?: string };
	const listed = row.tagline !== null && row.removed === 0;
	const badges = listed
		? await db.all<{ board: string; earned_at: number }>(
				'SELECT board, earned_at FROM discover_badges WHERE post_id = ? ORDER BY earned_at DESC LIMIT 60',
				postId
			)
		: [];
	return {
		id: postId,
		name: row.name,
		url: postUrl({ id: postId, slug: row.slug, type: row.type }),
		listed,
		aiScore: listed ? row.ai_score : null,
		aiReason: listed ? row.ai_reason : null,
		badges: badges.map((b) => ({ board: b.board, earnedAt: b.earned_at })),
		tagline: listed ? row.tagline! : row.one_liner,
		description: listed ? (row.description ?? '') : '',
		logoKey: listed ? row.logo_key : null,
		repoUrl: listed ? row.repo_url : (links.repo ?? null),
		liveUrl: listed ? row.live_url : (links.live ?? null)
	};
}

/** Lists a build, or updates its listing (upvotes and the listing date are kept). */
export async function saveListing(
	env: Env,
	db: Db,
	me: SessionUser,
	raw: Record<string, unknown>,
	now = Date.now()
) {
	const postId = typeof raw.postId === 'string' ? raw.postId : '';
	const post = /^[0-9A-Z]{26}$/.test(postId)
		? await db.first<{
				author_id: string;
				status: string;
				type: string;
				visibility: string | null;
				name: string | null;
				one_liner: string | null;
				body: string;
			}>(
				`SELECT p.author_id, p.status, p.type, c.visibility, b.name, b.one_liner,
				        substr(p.body, 1, 1500) AS body
				   FROM posts p LEFT JOIN builds b ON b.post_id = p.id
				   LEFT JOIN communities c ON c.id = p.community_id WHERE p.id = ?`,
				postId
			)
		: null;
	if (!post || post.status !== 'live' || post.type !== 'build') throw errors.notFound();
	if (post.author_id !== me.id) throw errors.forbidden('Only the builder can list this build.');
	if (post.visibility === 'private')
		throw fail('discover_private', 'Builds in private communities can’t be listed.', 403);
	const tagline = typeof raw.tagline === 'string' ? raw.tagline.trim() : '';
	if (!tagline) throw fail('tagline_required', 'Add a tagline.');
	if ([...tagline].length > DISCOVER_TAGLINE_MAX)
		throw fail('tagline_too_long', `Taglines are up to ${DISCOVER_TAGLINE_MAX} characters.`);
	const description = typeof raw.description === 'string' ? raw.description.trim() : '';
	if ([...description].length > DISCOVER_DESCRIPTION_MAX)
		throw fail(
			'description_too_long',
			`Descriptions are up to ${DISCOVER_DESCRIPTION_MAX} characters.`
		);
	const repoUrl = optionalUrl(raw.repoUrl, 'The repo link');
	const liveUrl = optionalUrl(raw.liveUrl, 'The live link');
	let logoKey: string | null = null;
	if (raw.logoKey) {
		if (!uploadsEnabled(env))
			throw fail('uploads_disabled', 'Image uploads are not available yet.');
		const key = typeof raw.logoKey === 'string' ? raw.logoKey : '';
		const m = /^[a-f0-9]{64}$/.test(key)
			? await db.first<{ mime: string; width: number; height: number }>(
					"SELECT mime, width, height FROM media WHERE sha256 = ? AND scope = 'public' AND EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = media.sha256 AND u.user_id = ?)",
					key,
					me.id
				)
			: null;
		if (!m) throw fail('discover_logo', 'Upload the logo again.');
		if (
			m.mime === 'image/gif' ||
			m.width !== m.height ||
			m.width < DISCOVER_LOGO_MIN ||
			m.width > DISCOVER_LOGO_MAX
		)
			throw fail(
				'discover_logo',
				`Logos are square images between ${DISCOVER_LOGO_MIN} and ${DISCOVER_LOGO_MAX} px.`
			);
		logoKey = key;
	}
	const existing = await db.first<{ removed: number }>(
		'SELECT removed FROM discover_listings WHERE post_id = ?',
		postId
	);
	if (!existing || existing.removed) {
		const since = periodStart('today', now);
		const today = await db.first<{ n: number }>(
			'SELECT COUNT(*) AS n FROM discover_listings INDEXED BY discover_author WHERE author_id = ? AND listed_at >= ?',
			me.id,
			since
		);
		if ((today?.n ?? 0) >= DISCOVER_DAILY_LISTINGS)
			throw fail(
				'discover_daily',
				`You can list up to ${DISCOVER_DAILY_LISTINGS} builds a day. Try again tomorrow.`,
				429
			);
	}
	if (existing?.removed) throw fail('discover_removed', 'This listing was taken down.', 403);
	// The AI check runs last, so refused saves spend nothing. Problems it finds go back to the
	// form to fix; when it can't answer, the listing goes up on the checks above alone.
	const check = await checkListing(
		env,
		{
			name: post.name ?? '',
			oneLiner: post.one_liner ?? '',
			post: post.body,
			tagline,
			description,
			repoUrl,
			liveUrl
		},
		now
	);
	if (check?.issues.length)
		throw new ApiError(
			422,
			'listing_needs_fixes',
			check.issues.length === 1
				? 'Fix the marked field, then save again.'
				: 'Fix the marked fields, then save again.',
			{},
			check.issues[0]!.field,
			check.issues
		);
	await env.DB.prepare(
		`INSERT INTO discover_listings (post_id, author_id, tagline, description, logo_key, repo_url, live_url,
		                                listed_at, ai_score, ai_reason)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT (post_id) DO UPDATE SET tagline = excluded.tagline, description = excluded.description,
		   logo_key = excluded.logo_key, repo_url = excluded.repo_url, live_url = excluded.live_url,
		   ai_score = excluded.ai_score, ai_reason = excluded.ai_reason`
	)
		.bind(
			postId,
			me.id,
			tagline,
			description,
			logoKey,
			repoUrl,
			liveUrl,
			now,
			check?.score ?? null,
			check?.reason ?? null
		)
		.run();
	return {
		id: postId,
		listed: true,
		aiScore: check?.score ?? null,
		aiReason: check?.reason ?? null
	};
}

/** The builder takes the listing down (upvotes go with it); admins take it down for good. */
export async function removeListing(env: Env, db: Db, me: SessionUser, postId: string) {
	const row = await db.first<{ author_id: string }>(
		'SELECT author_id FROM discover_listings WHERE post_id = ?',
		postId
	);
	if (!row) throw errors.notFound();
	if (row.author_id === me.id && !isAdmin(me)) {
		await env.DB.prepare('DELETE FROM discover_listings WHERE post_id = ?').bind(postId).run();
	} else if (isAdmin(me)) {
		await env.DB.prepare('UPDATE discover_listings SET removed = 1 WHERE post_id = ?')
			.bind(postId)
			.run();
	} else throw errors.forbidden();
	return { ok: true };
}

export async function setUpvote(
	env: Env,
	db: Db,
	me: SessionUser,
	postId: string,
	on: boolean,
	now = Date.now()
): Promise<{ upvoted: boolean; upvotes: number }> {
	const row = await db.first<{ author_id: string; removed: number }>(
		'SELECT author_id, removed FROM discover_listings WHERE post_id = ?',
		postId
	);
	if (!row || row.removed) throw errors.notFound();
	if (row.author_id === me.id) throw fail('discover_own', 'You can’t upvote your own build.');
	if (now - me.createdAt < DISCOVER_VOTE_MIN_ACCOUNT_MS)
		throw fail('discover_new', 'Accounts can upvote after their first week on Cleed.', 403);
	const results = await env.DB.batch(
		on
			? [
					env.DB.prepare(
						'INSERT OR IGNORE INTO discover_votes (post_id, user_id, created_at) VALUES (?, ?, ?)'
					).bind(postId, me.id, now),
					env.DB.prepare(
						'UPDATE discover_listings SET upvotes = upvotes + changes() WHERE post_id = ? RETURNING upvotes'
					).bind(postId)
				]
			: [
					env.DB.prepare('DELETE FROM discover_votes WHERE post_id = ? AND user_id = ?').bind(
						postId,
						me.id
					),
					env.DB.prepare(
						'UPDATE discover_listings SET upvotes = max(0, upvotes - changes()) WHERE post_id = ? RETURNING upvotes'
					).bind(postId)
				]
	);
	const upvotes = (results[1]?.results?.[0] as { upvotes?: number } | undefined)?.upvotes ?? 0;
	return { upvoted: on, upvotes };
}
