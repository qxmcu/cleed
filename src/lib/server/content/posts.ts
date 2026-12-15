// Creating, editing and deleting posts (build-spec › Editor; Key user flow 5).
// Checks before posting: flair, alt text, self-promo cooldown, first-24-hours link block,
// duplicates of the last 10 posts, Builder tier for builds, the one-time content notice.
import { errors, ApiError } from '../errors.ts';
import { sha256Hex } from '../keys.ts';
import { ulid } from '../../shared/ulid.ts';
import { FLAIRS, type Flair } from '../../shared/catalog.ts';
import { asActor, buildPosting, canPostLinks, type Actor } from '../permissions.ts';
import { userById } from '../auth/session.ts';
import { Db } from '../db.ts';
import { firstPostHumanCheck, readTurnstileToken } from '../turnstile.ts';
import { clientIp } from '../http.ts';
import { consentStatement, latestConsent } from '../consent.ts';
import { maskText } from './swears.ts';
import { mentionedHandles, plainExcerpt, renderMarkdown } from './markdown.ts';
import { moderationWordLists, reviewContent } from '../moderation/review.ts';
import { unfurl } from './unfurl.ts';
import { closeTargetStatements } from '../moderation/close.ts';
import { canPostInHub } from './hubs.ts';
import { checkPostFlair } from './community-flairs.ts';
import {
	autoQueue,
	buildCountStatement,
	buildMentionId,
	recomputeBuildScore,
	refreshProgress
} from './builds.ts';
import { enterShipFriday } from './ship-friday.ts';
import { notify } from '../notify/notify.ts';
import { slugify } from '../../shared/slug.ts';

import {
	POST_TYPES,
	MICRO_MAX,
	BODY_MAX,
	TITLE_MAX,
	BUILD_NAME_MAX,
	ONE_LINER_MAX,
	MAX_IMAGES,
	MAX_STACK,
	MAX_LINKS,
	BUILD_STATUSES,
	FEEDBACK_MODES,
	LINK_KINDS,
	type PostType
} from '../../shared/post-rules.ts';
import { uploadsEnabled } from '../media/store.ts';
import { releaseMedia } from '../media/release.ts';
export {
	POST_TYPES,
	MICRO_MAX,
	BODY_MAX,
	TITLE_MAX,
	ONE_LINER_MAX,
	MAX_IMAGES,
	MAX_STACK,
	MAX_LINKS,
	BUILD_STATUSES,
	FEEDBACK_MODES,
	type PostType
};
export const SELF_PROMO_COOLDOWN_MS = 48 * 3_600_000;
export const EDIT_GRACE_MS = 10 * 60_000;

export type ImageInput = { key: string; alt: string; ai: boolean };
export type BuildInput = {
	name: string;
	oneLiner: string;
	status: (typeof BUILD_STATUSES)[number];
	links: Partial<Record<(typeof LINK_KINDS)[number], string>>;
	stack: string[];
	coverKey?: string | null;
};
export type PostInput = {
	type: PostType;
	title: string | null;
	body: string;
	flair: Flair;
	communityId: string | null;
	/** The community's own post flair (required on new community posts). */
	communityFlairId: string | null;
	alsoMain: boolean;
	hubId: string | null;
	isMature: boolean;
	aiAssisted: boolean;
	feedbackMode: (typeof FEEDBACK_MODES)[number] | null;
	link: string | null;
	images: ImageInput[];
	build: BuildInput | null;
	contentAck: boolean;
	/** A news item this discussion is about (the Discuss button on news). */
	newsItemId: string | null;
	/** The post or build this quote post quotes (Quote on a post); null when none. */
	quoteOf: string | null;
	/** Turnstile token for the first-post human check; null when the widget couldn't load. */
	turnstileToken: string | null;
};

const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isHttpsUrl = (v: string) => {
	try {
		const u = new URL(v);
		return u.protocol === 'https:' && !u.username && !u.password;
	} catch {
		return false;
	}
};

/** Shape and length checks for a new or edited post. Throws 400 with a field-specific code. */
export function parsePostInput(raw: Record<string, unknown>, uploadsEnabled: boolean): PostInput {
	const type = raw.type;
	if (!isStr(type) || !(POST_TYPES as readonly string[]).includes(type))
		throw fail('type', 'Pick a post type.');
	const flair = raw.flair;
	if (!isStr(flair) || !FLAIRS.some((f) => f.id === flair))
		throw fail('flair_required', 'Pick a flair.');
	const title = isStr(raw.title) ? raw.title.trim() : '';
	const body = isStr(raw.body) ? raw.body.replace(/\r\n/g, '\n').trim() : '';

	if (type === 'post') {
		if (!body) throw fail('body_required', 'Write something first.');
		if ([...body].length > MICRO_MAX)
			throw fail('body_too_long', `Posts are up to ${MICRO_MAX} characters.`);
	} else {
		if ((type === 'discussion' || type === 'devlog') && !title)
			throw fail('title_required', 'Add a title.');
		if ([...body].length > BODY_MAX)
			throw fail('body_too_long', `That's over ${BODY_MAX.toLocaleString('en-GB')} characters.`);
		if (type !== 'build' && !body) throw fail('body_required', 'Write something first.');
	}
	if ([...title].length > TITLE_MAX)
		throw fail('title_too_long', `Titles are up to ${TITLE_MAX} characters.`);

	let build: BuildInput | null = null;
	if (type === 'build') {
		const b = (raw.build ?? {}) as Record<string, unknown>;
		const name = isStr(b.name) ? b.name.trim() : '';
		const oneLiner = isStr(b.oneLiner) ? b.oneLiner.trim() : '';
		if (!name) throw fail('name_required', 'Give your build a name.');
		if ([...name].length > BUILD_NAME_MAX)
			throw fail('name_too_long', `Names are up to ${BUILD_NAME_MAX} characters.`);
		if (!oneLiner) throw fail('one_liner_required', 'Add a one-liner.');
		if ([...oneLiner].length > ONE_LINER_MAX)
			throw fail('one_liner_too_long', `One-liners are up to ${ONE_LINER_MAX} characters.`);
		const status =
			isStr(b.status) && (BUILD_STATUSES as readonly string[]).includes(b.status)
				? (b.status as BuildInput['status'])
				: null;
		if (!status) throw fail('build_status', 'Pick a status.');
		const links: BuildInput['links'] = {};
		const rawLinks = (b.links ?? {}) as Record<string, unknown>;
		for (const [k, v] of Object.entries(rawLinks)) {
			if (!(LINK_KINDS as readonly string[]).includes(k)) throw fail('links', 'Unknown link type.');
			if (v === '' || v === null || v === undefined) continue;
			if (!isStr(v) || !isHttpsUrl(v) || v.length > 500)
				throw fail('links', 'Links must start with https://');
			links[k as keyof BuildInput['links']] = v;
		}
		if (Object.keys(links).length > MAX_LINKS) throw fail('links', `Up to ${MAX_LINKS} links.`);
		const stack = Array.isArray(b.stack) ? b.stack : [];
		if (stack.length > MAX_STACK) throw fail('stack', `Up to ${MAX_STACK} stack tags.`);
		const cleanStack = [
			...new Set(
				stack
					.map((s) => (isStr(s) ? s.trim().toLowerCase() : ''))
					.filter((s) => /^[a-z0-9+#.\- ]{1,30}$/.test(s))
			)
		];
		if (cleanStack.length !== stack.length)
			throw fail('stack', 'Stack tags are short words like "svelte" or "c++".');
		const coverKey = isStr(b.coverKey) && b.coverKey ? b.coverKey : null;
		if (coverKey && !uploadsEnabled)
			throw fail('uploads_disabled', 'Image uploads are not available yet.');
		build = { name, oneLiner, status, links, stack: cleanStack, coverKey };
	}

	const images: ImageInput[] = [];
	if (Array.isArray(raw.images) && raw.images.length) {
		if (!uploadsEnabled) throw fail('uploads_disabled', 'Image uploads are not available yet.');
		if (raw.images.length > MAX_IMAGES) throw fail('images', `Up to ${MAX_IMAGES} images.`);
		for (const img of raw.images as Record<string, unknown>[]) {
			const key = isStr(img?.key) ? img.key : '';
			const alt = isStr(img?.alt) ? img.alt.trim() : '';
			if (!/^[a-f0-9]{64}$/.test(key)) throw fail('images', 'That image could not be found.');
			if (!alt) throw fail('alt_required', 'Add alt text to every image.');
			if (alt.length > 250) throw fail('alt_too_long', 'Alt text is up to 250 characters.');
			if (typeof img.ai !== 'boolean')
				throw fail('ai_label_required', 'Say whether each image is AI-generated or AI-edited.');
			images.push({ key, alt, ai: img.ai });
		}
	}

	const link = isStr(raw.link) && raw.link.trim() ? raw.link.trim() : null;
	if (link && (!isHttpsUrl(link) || link.length > 500))
		throw fail('link', 'Links must start with https://');
	const feedbackMode =
		isStr(raw.feedbackMode) && (FEEDBACK_MODES as readonly string[]).includes(raw.feedbackMode)
			? (raw.feedbackMode as PostInput['feedbackMode'])
			: null;
	if (raw.feedbackMode && !feedbackMode) throw fail('feedback_mode', 'Unknown feedback mode.');

	return {
		type: type as PostType,
		title: title || null,
		body,
		flair: flair as Flair,
		communityId: isStr(raw.communityId) && raw.communityId ? raw.communityId : null,
		communityFlairId:
			isStr(raw.communityFlairId) && raw.communityFlairId ? raw.communityFlairId : null,
		alsoMain: raw.alsoMain !== false,
		hubId: isStr(raw.hubId) && raw.hubId ? raw.hubId : null,
		isMature: raw.isMature === true,
		aiAssisted: raw.aiAssisted === true,
		feedbackMode,
		link,
		images,
		build,
		contentAck: raw.contentAck === true,
		newsItemId:
			type === 'discussion' &&
			isStr(raw.newsItemId) &&
			/^[0-9A-HJKMNP-TV-Z]{26}$/.test(raw.newsItemId)
				? raw.newsItemId
				: null,
		quoteOf:
			(type === 'post' || type === 'discussion') &&
			isStr(raw.quoteOf) &&
			/^[0-9A-HJKMNP-TV-Z]{26}$/.test(raw.quoteOf)
				? raw.quoteOf
				: null,
		turnstileToken: readTurnstileToken(raw.turnstileToken)
	};
}

const URL_IN_TEXT = /\bhttps?:\/\/[^\s<>()]+|\bwww\.[a-z0-9-]+\.[a-z]{2,}/i;

export function containsLink(input: Pick<PostInput, 'body' | 'link' | 'build' | 'title'>): boolean {
	if (input.link) return true;
	if (input.build && Object.keys(input.build.links).length) return true;
	return URL_IN_TEXT.test(input.body) || URL_IN_TEXT.test(input.title ?? '');
}

/** Show & Tell and builds are self-promo; so is a discussion linking to one's own build. */
async function isSelfPromo(env: Env, authorId: string, input: PostInput): Promise<boolean> {
	if (input.type === 'build' || input.flair === 'show_and_tell') return true;
	if (input.type !== 'discussion') return false;
	const ids = [
		...new Set([...input.body.matchAll(/\/(?:b|p)\/([0-9A-HJKMNP-TV-Z]{26})/g)].map((m) => m[1]!))
	].slice(0, 10);
	if (!ids.length) return false;
	const own = await env.DB.prepare(
		`SELECT 1 FROM posts WHERE id IN (${ids.map(() => '?').join(',')}) AND author_id = ? AND type = 'build' LIMIT 1`
	)
		.bind(...ids, authorId)
		.first();
	return !!own;
}

/** When the next Show & Tell is allowed, or null if now. */
export async function selfPromoAvailableAt(
	env: Env,
	authorId: string,
	now = Date.now()
): Promise<number | null> {
	const last = await env.DB.prepare(
		`SELECT created_at FROM posts
		  WHERE author_id = ? AND created_at > ? AND listed = 1 AND status != 'deleted'
		    AND (flair = 'show_and_tell' OR type = 'build' OR body_hash LIKE 'promo:%')
		  ORDER BY created_at DESC LIMIT 1`
	)
		.bind(authorId, now - SELF_PROMO_COOLDOWN_MS)
		.first<{ created_at: number }>();
	return last ? last.created_at + SELF_PROMO_COOLDOWN_MS : null;
}

export async function contentHash(
	input: Pick<PostInput, 'title' | 'body'>,
	promo: boolean
): Promise<string> {
	const norm = `${input.title ?? ''}\n${input.body}`.toLowerCase().replace(/\s+/g, ' ').trim();
	return `${promo ? 'promo:' : ''}${await sha256Hex(norm)}`;
}

async function isDuplicate(env: Env, authorId: string, hash: string): Promise<boolean> {
	const recent = await env.DB.prepare(
		`SELECT body_hash FROM posts WHERE author_id = ? AND status != 'deleted' ORDER BY created_at DESC LIMIT 10`
	)
		.bind(authorId)
		.all<{ body_hash: string | null }>();
	const bare = hash.replace(/^promo:/, '');
	return recent.results.some((r) => r.body_hash?.replace(/^promo:/, '') === bare);
}

/**
 * A post or build can be quoted or reposted when it is live, the member can see it (Mature only
 * for adults who see Mature, no block either way, not hidden in a private community) and it isn't
 * itself a plain repost.
 */
export async function checkQuotable(env: Env, me: Actor, postId: string) {
	const t = await env.DB.prepare(
		`SELECT p.author_id, p.status, p.is_mature, p.repost, p.community_id,
		        (SELECT c.visibility FROM communities c WHERE c.id = p.community_id) AS visibility,
		        (SELECT 1 FROM blocks b WHERE (b.user_id = ?1 AND b.blocked_id = p.author_id)
		            OR (b.user_id = p.author_id AND b.blocked_id = ?1) LIMIT 1) AS blocked
		   FROM posts p WHERE p.id = ?2`
	)
		.bind(me.id, postId)
		.first<{
			author_id: string;
			status: string;
			is_mature: number;
			repost: number;
			community_id: string | null;
			visibility: string | null;
			blocked: number | null;
		}>();
	if (!t || t.status !== 'live' || t.blocked || t.repost)
		throw fail('quote_gone', 'That post can’t be shared.', 404);
	if (t.is_mature && me.ageBand !== '18+')
		throw fail('quote_gone', 'That post can’t be shared.', 404);
	if (t.visibility === 'private')
		throw fail('quote_private', 'Posts from private communities can’t be shared.', 403);
	return t;
}

async function checkReferences(env: Env, me: Actor, input: PostInput, editing = false) {
	if (input.communityId) {
		const c = await env.DB.prepare(
			`SELECT c.archived, c.allow_mature, c.allowed_flairs, c.allowed_types, c.visibility,
			        c.user_flair_required,
			        (SELECT 1 FROM community_bans b WHERE b.community_id = c.id AND b.user_id = ?1
			         AND (b.expires_at IS NULL OR b.expires_at > ?2)) AS banned,
			        (SELECT 1 FROM community_members m WHERE m.community_id = c.id AND m.user_id = ?1) AS member,
			        (SELECT m.rules_accepted_at IS NOT NULL FROM community_members m
			          WHERE m.community_id = c.id AND m.user_id = ?1) AS accepted,
			        (SELECT m.user_flair_id IS NOT NULL FROM community_members m
			          WHERE m.community_id = c.id AND m.user_id = ?1) AS has_flair,
			        EXISTS (SELECT 1 FROM community_rules r WHERE r.community_id = c.id) AS has_rules
			   FROM communities c WHERE c.id = ?3`
		)
			.bind(me.id, Date.now(), input.communityId)
			.first<{
				archived: number;
				allow_mature: number;
				allowed_flairs: string;
				allowed_types: string;
				visibility: string;
				banned: number | null;
				member: number | null;
				user_flair_required: number;
				accepted: number | null;
				has_flair: number | null;
				has_rules: number;
			}>();
		// An edit keeps the post where it is: an archived community or one the author has since
		// left doesn't block fixing a typo (L6). A community ban still does.
		if (!c || (c.archived && !editing))
			throw fail('community', 'That community is not taking posts.');
		if (c.banned) throw errors.forbidden('You are banned from that community.');
		// A community with rules (or a mandatory user flair) takes posts from members who joined
		// on those terms: ticked the rules and picked the flair. Admins post anywhere.
		if (
			!editing &&
			me.role !== 'admin' &&
			((c.has_rules && !c.accepted) || (c.user_flair_required && !c.has_flair))
		)
			throw fail(
				'community_terms',
				'Join the community and accept its rules before posting there.',
				403
			);
		// Every new post in a community picks one of its post flairs; an edit may keep an older
		// post's missing one.
		await checkPostFlair(new Db(env.DB), input.communityId, input.communityFlairId, !editing);
		if (c.visibility === 'private') {
			if (!c.member && me.role !== 'admin' && !editing)
				throw fail('community', 'That community is not taking posts.');
			// Private posts stay inside the community.
			input.alsoMain = false;
		}
		const list = (s: string) => {
			try {
				return JSON.parse(s) as string[];
			} catch {
				return [];
			}
		};
		const flairs = list(c.allowed_flairs);
		const types = list(c.allowed_types);
		if (flairs.length && !flairs.includes(input.flair))
			throw fail('community_flair', 'That flair isn’t allowed in this community.');
		if (types.length && !types.includes(input.type))
			throw fail('community_type', 'That post type isn’t allowed in this community.');
		if (input.isMature && !c.allow_mature)
			throw fail('community_mature', 'This community doesn’t allow Mature posts.');
	}
	if (input.hubId) {
		if (!(await canPostInHub(env, me.id, input.hubId)))
			throw fail('hub', 'Pick one of your project hubs.');
	}
	const keys = [
		...input.images.map((i) => i.key),
		...(input.build?.coverKey ? [input.build.coverKey] : [])
	];
	if (keys.length) {
		const found = await env.DB.prepare(
			`SELECT sha256 FROM media WHERE sha256 IN (${keys.map(() => '?').join(',')}) AND EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = media.sha256 AND u.user_id = ?) AND scope = 'public'`
		)
			.bind(...keys, me.id)
			.all<{ sha256: string }>();
		if (new Set(found.results.map((r) => r.sha256)).size !== new Set(keys).size) {
			throw fail('images', 'That image could not be found.');
		}
	}
}

export type HeldReason = 'builder_queue' | 'human_check';
export type CreateResult = {
	id: string;
	slug: string;
	status: 'live' | 'held';
	heldReason: HeldReason | null;
	url: string;
};

export function postUrl(p: { id: string; slug: string; type: string }) {
	// An empty slug (old or imported rows) gives /p/:id, never /p/:id/, which would loop with
	// the trailing-slash redirect.
	const tail = p.slug ? `/${p.slug}` : '';
	return p.type === 'build' ? `/b/${p.id}${tail}` : `/p/${p.id}${tail}`;
}

type Waiter = (p: Promise<unknown>) => void;

export async function createPost(
	env: Env,
	request: Request,
	me: Actor,
	input: PostInput,
	waitUntil: Waiter,
	now = Date.now()
): Promise<CreateResult> {
	// One-time content notice before a first post (Legal checkpoint 7).
	const ack = await latestConsent(env, me.id, 'content_ack');
	if (!ack && !input.contentAck) {
		throw fail('content_ack_required', 'Please read and accept the posting notice first.', 428);
	}

	// Fail-open human check, once, on the first post (blueprint › Bot shield). No valid token
	// (ad blocker, script blocked, siteverify down) still posts: held for review, and the
	// account gets the stricter new-account limits (permissions.ts › isUnverifiedNew).
	const humanCheck = await firstPostHumanCheck(env, me, input.turnstileToken, clientIp(request));
	if (humanCheck) me = { ...me, humanCheck };

	if (input.isMature && me.ageBand !== '18+') throw errors.forbidden();
	if (containsLink(input) && !canPostLinks(me, now)) {
		throw fail('link_blocked', 'New accounts can add links after their first 24 hours.', 403);
	}

	let status: 'live' | 'held' = 'live';
	let heldReason: HeldReason | null = null;
	if (input.type === 'build') {
		const mode = buildPosting(me);
		if (mode === 'no') throw errors.forbidden('Builds are for Builders.');
		if (mode === 'queue') {
			const open = await env.DB.prepare(
				"SELECT 1 FROM builder_requests WHERE user_id = ? AND status = 'open' LIMIT 1"
			)
				.bind(me.id)
				.first();
			if (open)
				throw fail(
					'builder_queue_used',
					'Your build is already waiting for review. Become a Builder to post more.',
					403
				);
			status = 'held';
			heldReason = 'builder_queue';
		}
	}
	if (humanCheck === 'unverified' && status === 'live') {
		status = 'held';
		heldReason = 'human_check';
	}

	const promo = await isSelfPromo(env, me.id, input);
	if (promo) {
		const at = await selfPromoAvailableAt(env, me.id, now);
		if (at) {
			throw new ApiError(429, 'self_promo_cooldown', 'One Show & Tell every 48 hours.', {
				'x-available-at': String(at)
			});
		}
	}

	const hash = await contentHash(input, promo);
	if (await isDuplicate(env, me.id, hash)) throw fail('duplicate', 'Looks like a repeat', 409);
	await checkReferences(env, me, input);
	if (input.newsItemId) {
		const news = await env.DB.prepare('SELECT 1 FROM news_items WHERE id = ?')
			.bind(input.newsItemId)
			.first();
		if (!news) throw fail('news_gone', 'That news item is no longer available.', 404);
	}
	if (input.quoteOf) await checkQuotable(env, me, input.quoteOf);

	const id = ulid(now);
	const slug = slugify(input.build?.name ?? input.title ?? plainExcerpt(input.body, 60));
	const words = await moderationWordLists(env);
	const bodyMasked = maskText(input.body, new Set(words.masked));
	const statements: D1PreparedStatement[] = [
		env.DB.prepare(
			`INSERT INTO posts (id, author_id, type, title, body, body_masked, body_html, body_html_masked, flair,
			                    community_id, also_main, hub_id, link_url, is_mature, ai_assisted, feedback_mode,
			                    status, held_reason, last_activity_at, created_at, listed, newcomer, images,
			                    body_hash, slug, news_item_id, quote_of, community_flair_id)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
		).bind(
			id,
			me.id,
			input.type,
			input.title,
			input.body,
			bodyMasked,
			renderMarkdown(input.body, { mask: false, extraWords: words.always }),
			renderMarkdown(input.body, { mask: true, extraWords: words.masked }),
			input.flair,
			input.communityId,
			input.alsoMain ? 1 : 0,
			input.hubId,
			input.link,
			input.isMature ? 1 : 0,
			input.aiAssisted ? 1 : 0,
			input.feedbackMode,
			status,
			heldReason,
			now,
			now,
			me.postCount < 3 ? 1 : 0,
			JSON.stringify(input.images),
			hash,
			slug,
			input.newsItemId,
			input.quoteOf,
			input.communityId ? input.communityFlairId : null
		),
		env.DB.prepare(
			`INSERT INTO counters (key, value)
			 SELECT ?, 1 FROM users WHERE id = ? AND post_count = 0
			 ON CONFLICT(key) DO UPDATE SET value = value + 1`
		).bind('first_post:' + new Date(now).toISOString().slice(0, 10), me.id),
		env.DB.prepare('UPDATE users SET post_count = post_count + 1 WHERE id = ?').bind(me.id)
	];
	if (humanCheck)
		statements.push(
			env.DB.prepare('UPDATE users SET human_check = ? WHERE id = ? AND human_check IS NULL').bind(
				humanCheck,
				me.id
			)
		);
	if (input.build) {
		statements.push(
			env.DB.prepare(
				`INSERT INTO builds (post_id, name, one_liner, cover_key, build_status, links, stack, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
			).bind(
				id,
				input.build.name,
				input.build.oneLiner,
				input.build.coverKey ?? null,
				input.build.status,
				JSON.stringify(input.build.links),
				JSON.stringify(input.build.stack),
				now
			)
		);
	}
	if (input.type === 'build' && status === 'live')
		statements.push(buildCountStatement(env, me.id, 1));
	if (input.communityId && status === 'live')
		statements.push(
			env.DB.prepare('UPDATE communities SET last_post_at = ? WHERE id = ?').bind(
				now,
				input.communityId
			)
		);
	// A held discussion counts once a moderator approves it (publishApproved), not before (L16).
	if (input.newsItemId && status === 'live')
		statements.push(
			env.DB.prepare(
				'UPDATE news_items SET discussion_count = discussion_count + 1 WHERE id = ?'
			).bind(input.newsItemId)
		);
	if (input.quoteOf && status === 'live')
		statements.push(
			env.DB.prepare('UPDATE posts SET repost_count = repost_count + 1 WHERE id = ?').bind(
				input.quoteOf
			)
		);
	const mentioned = buildMentionId(input.link, new URL(request.url).origin);
	if (mentioned && status === 'live')
		statements.push(
			env.DB.prepare(
				`INSERT OR IGNORE INTO build_mentions (build_id, post_id, created_at)
				 SELECT post_id, ?, ? FROM builds WHERE post_id = ?`
			).bind(id, now, mentioned)
		);
	if (heldReason === 'builder_queue') {
		statements.push(
			env.DB.prepare(
				'INSERT INTO builder_requests (id, user_id, post_id, created_at) VALUES (?, ?, ?, ?)'
			).bind(ulid(now), me.id, id, now)
		);
	}
	for (const img of input.images) {
		statements.push(
			env.DB.prepare(
				'UPDATE media SET ref_count = ref_count + 1, ai_generated = ? WHERE sha256 = ?'
			).bind(img.ai ? 1 : 0, img.key)
		);
	}
	if (!ack)
		statements.push(
			await consentStatement(env, request, me.id, 'content_ack', 'given', 'dialog', now)
		);
	await env.DB.batch(statements);

	const url = postUrl({ id, slug, type: input.type });
	if (input.type === 'build' && status === 'live') {
		await recomputeBuildScore(env, id);
		await autoQueue(env, me.id, id, now);
		await enterShipFriday(env, me, id, now);
		waitUntil(refreshProgress(env, me.id, now));
	}
	if (status === 'live') waitUntil(afterPublish(env, me, { id, url, input }));
	else waitUntil(reviewContent(env, `post:${id}`));
	return { id, slug, status, heldReason, url };
}

/** Runs fn over items, at most `limit` at a time. */
async function eachLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<unknown>) {
	for (let i = 0; i < items.length; i += limit)
		await Promise.allSettled(items.slice(i, i + limit).map(fn));
}

/**
 * Background work after a post goes live: AI review first, then (only if the post is still
 * live) link preview, mentions and followers' bells, so nothing rings for a post the review
 * holds or removes. `review: false` skips the AI pass when a moderator just approved the post.
 */
export async function afterPublish(
	env: Env,
	me: Actor,
	p: {
		id: string;
		url: string;
		input: Pick<PostInput, 'title' | 'body' | 'link' | 'type' | 'build'> & {
			quoteOf?: string | null;
			hubId?: string | null;
		};
	},
	opts: { review?: boolean } = {}
) {
	if (opts.review !== false) {
		try {
			await reviewContent(env, `post:${p.id}`);
		} catch (problem) {
			console.error(
				JSON.stringify({ event: 'after_publish_review', post: p.id, error: String(problem) })
			);
		}
	}
	const current = await env.DB.prepare(
		`SELECT link_url, EXISTS (SELECT 1 FROM moderation_backlog WHERE target = ?) AS backlog,
		        (SELECT c.id FROM communities c WHERE c.id = posts.community_id AND c.visibility = 'private') AS private_community
		   FROM posts WHERE id = ? AND status = 'live'`
	)
		.bind('post:' + p.id, p.id)
		.first<{ link_url: string | null; backlog: number; private_community: string | null }>();
	if (!current) return;
	const tasks: Promise<unknown>[] = [];
	if (p.input.link && current.link_url === p.input.link && !current.backlog) {
		tasks.push(refreshLinkMeta(env, p.id, p.input.link));
	}
	tasks.push(notifyMentions(env, me, p.input.body, `post:${p.id}`, p.url));
	if (p.input.type === 'devlog' && p.input.hubId) {
		const hubId = p.input.hubId;
		const closed = current.private_community;
		tasks.push(
			(async () => {
				// A devlog in a private community rings only hub followers who can open it (L17).
				const followers = await env.DB.prepare(
					`SELECT f.follower_id FROM follows f INDEXED BY follows_followee
					  WHERE f.followee_type = 'hub' AND f.followee_id = ?1
					    AND (?2 IS NULL
					         OR EXISTS (SELECT 1 FROM community_members m WHERE m.community_id = ?2 AND m.user_id = f.follower_id)
					         OR EXISTS (SELECT 1 FROM community_mods m WHERE m.community_id = ?2 AND m.user_id = f.follower_id))
					  LIMIT 500`
				)
					.bind(hubId, closed)
					.all<{ follower_id: string }>();
				await eachLimited(followers.results, 10, (f) =>
					notify(env, {
						userId: f.follower_id,
						type: 'hub_devlog',
						actorId: me.id,
						target: `post:${p.id}`,
						text: `${me.displayName} posted a devlog in a hub you follow`,
						url: p.url
					})
				);
			})()
		);
	}
	if (p.input.quoteOf) {
		const quoted = p.input.quoteOf;
		tasks.push(
			(async () => {
				const t = await env.DB.prepare('SELECT author_id FROM posts WHERE id = ?')
					.bind(quoted)
					.first<{ author_id: string }>();
				if (t)
					await notify(env, {
						userId: t.author_id,
						type: 'repost',
						actorId: me.id,
						target: `post:${quoted}`,
						groupKey: `repost:${quoted}`,
						text: `${me.displayName} quoted your post`,
						url: p.url
					});
			})()
		);
	}
	if (p.input.type === 'build') {
		tasks.push(
			(async () => {
				const followers = await env.DB.prepare(
					"SELECT follower_id FROM follows INDEXED BY follows_followee WHERE followee_type = 'user' AND followee_id = ? LIMIT 500"
				)
					.bind(me.id)
					.all<{ follower_id: string }>();
				await eachLimited(followers.results, 10, (f) =>
					notify(env, {
						userId: f.follower_id,
						type: 'new_build',
						actorId: me.id,
						target: `post:${p.id}`,
						text: `${me.displayName} posted a new build`,
						url: p.url
					})
				);
			})()
		);
	}
	await Promise.allSettled(tasks);
}

/** Fetches the link preview for a post's current link and stores it. */
export async function refreshLinkMeta(env: Env, postId: string, link: string) {
	const meta = await unfurl(env, link);
	await env.DB.prepare('UPDATE posts SET link_meta = ? WHERE id = ? AND link_url = ?')
		.bind(meta ? JSON.stringify(meta) : null, postId, link)
		.run();
}

/**
 * The "on going live" routine for a post a moderator approved after it was held: the same
 * counters and side effects createPost runs inline for a post that is live at once.
 */
export async function publishApproved(
	env: Env,
	postId: string,
	waitUntil: Waiter,
	now = Date.now()
) {
	const p = await env.DB.prepare(
		`SELECT p.id, p.author_id, p.type, p.slug, p.title, p.body, p.link_url, p.community_id, p.quote_of,
		        p.hub_id, p.listed, p.news_item_id, p.repost, b.name AS build_name
		   FROM posts p LEFT JOIN builds b ON b.post_id = p.id WHERE p.id = ? AND p.status = 'live'`
	)
		.bind(postId)
		.first<{
			id: string;
			author_id: string;
			type: PostType;
			slug: string;
			title: string | null;
			body: string;
			link_url: string | null;
			community_id: string | null;
			quote_of: string | null;
			hub_id: string | null;
			listed: number;
			news_item_id: string | null;
			repost: number;
			build_name: string | null;
		}>();
	if (!p) return;
	const user = await userById(new Db(env.DB), p.author_id);
	if (!user) return;
	const me = await asActor(env, user);
	const statements: D1PreparedStatement[] = [];
	if (p.type === 'build' && p.listed) statements.push(buildCountStatement(env, me.id, 1));
	if (p.community_id)
		statements.push(
			env.DB.prepare('UPDATE communities SET last_post_at = ? WHERE id = ?').bind(
				now,
				p.community_id
			)
		);
	if (p.quote_of)
		statements.push(
			env.DB.prepare('UPDATE posts SET repost_count = repost_count + 1 WHERE id = ?').bind(
				p.quote_of
			)
		);
	if (p.news_item_id && !p.repost)
		statements.push(
			env.DB.prepare(
				'UPDATE news_items SET discussion_count = discussion_count + 1 WHERE id = ?'
			).bind(p.news_item_id)
		);
	const mentioned = buildMentionId(p.link_url, env.PUBLIC_ORIGIN);
	if (mentioned)
		statements.push(
			env.DB.prepare(
				`INSERT OR IGNORE INTO build_mentions (build_id, post_id, created_at)
				 SELECT post_id, ?, ? FROM builds WHERE post_id = ?`
			).bind(p.id, now, mentioned)
		);
	if (statements.length) await env.DB.batch(statements);
	if (p.type === 'build') {
		await recomputeBuildScore(env, p.id);
		await autoQueue(env, me.id, p.id, now);
		await enterShipFriday(env, me, p.id, now);
		waitUntil(refreshProgress(env, me.id, now));
	}
	const url = postUrl(p);
	waitUntil(
		afterPublish(
			env,
			me,
			{
				id: p.id,
				url,
				input: {
					title: p.title,
					body: p.body,
					link: p.link_url,
					type: p.type,
					build: null,
					quoteOf: p.quote_of,
					hubId: p.hub_id
				}
			},
			{ review: false }
		)
	);
}

export async function notifyMentions(
	env: Env,
	me: { id: string; displayName: string },
	body: string,
	target: string,
	url: string
) {
	const handles = mentionedHandles(body);
	if (!handles.length) return;
	// Members who chose "People I follow" in Settings › Privacy only hear from people they follow.
	const users = await env.DB.prepare(
		`SELECT u.id FROM users u WHERE u.handle IN (${handles.map(() => '?').join(',')}) AND u.status = 'active'
		   AND (coalesce(json_extract(u.prefs, '$.mentions'), 'everyone') != 'following' OR EXISTS (
		     SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followee_type = 'user' AND f.followee_id = ?))`
	)
		.bind(...handles, me.id)
		.all<{ id: string }>();
	for (const u of users.results) {
		await notify(env, {
			userId: u.id,
			type: 'mention',
			actorId: me.id,
			target,
			text: `${me.displayName} mentioned you`,
			url
		});
	}
}

type OwnPost = {
	id: string;
	author_id: string;
	type: PostType;
	title: string | null;
	body: string;
	created_at: number;
	status: string;
	slug: string;
	flair: Flair;
	body_hash: string | null;
	link_url: string | null;
	community_id: string | null;
	community_flair_id: string | null;
};

/** The stored images a post shows (its images and, for a build, the cover). */
async function postMediaKeys(env: Env, id: string): Promise<string[]> {
	const row = await env.DB.prepare(
		'SELECT p.images, b.cover_key FROM posts p LEFT JOIN builds b ON b.post_id = p.id WHERE p.id = ?'
	)
		.bind(id)
		.first<{ images: string | null; cover_key: string | null }>();
	if (!row) return [];
	let images: { key?: unknown }[];
	try {
		images = JSON.parse(row.images ?? '[]') as { key?: unknown }[];
		if (!Array.isArray(images)) images = [];
	} catch {
		images = [];
	}
	return [
		...images.map((i) => (typeof i.key === 'string' ? i.key : '')),
		row.cover_key ?? ''
	].filter(Boolean);
}

export async function loadOwnPost(env: Env, me: { id: string }, id: string): Promise<OwnPost> {
	const p = await env.DB.prepare(
		'SELECT id, author_id, type, title, body, created_at, status, slug, flair, body_hash, link_url, community_id, community_flair_id FROM posts WHERE id = ?'
	)
		.bind(id)
		.first<OwnPost>();
	if (!p || p.status === 'deleted' || p.status === 'removed') throw errors.notFound();
	if (p.author_id !== me.id) throw errors.forbidden('Only the author can change this post.');
	return p;
}

/** Edits are allowed anytime; "edited" shows after the first 10 minutes. Builds keep revisions. */
export async function editPost(
	env: Env,
	me: Actor,
	id: string,
	input: PostInput,
	waitUntil: Waiter,
	now = Date.now()
) {
	const p = await loadOwnPost(env, me, id);
	if (input.type !== p.type) throw fail('type', "A post's type can't change.");
	if (input.isMature && me.ageBand !== '18+') throw errors.forbidden();
	if (containsLink(input) && !canPostLinks(me, now)) {
		throw fail('link_blocked', 'New accounts can add links after their first 24 hours.', 403);
	}
	// A post stays in the community it was posted to; its rules apply to the edit.
	input.communityId = p.community_id;
	// The community flair can change to another of the community's flairs; left out, it stays.
	if (!p.community_id) input.communityFlairId = null;
	else input.communityFlairId ??= p.community_flair_id;
	await checkReferences(env, me, input, true);
	// Turning a post into Show & Tell (or linking one's own build) counts against the 48-hour
	// cooldown, the same as posting it new.
	const wasPromo =
		p.type === 'build' || p.flair === 'show_and_tell' || !!p.body_hash?.startsWith('promo:');
	if (!wasPromo && (await isSelfPromo(env, me.id, input))) {
		const at = await selfPromoAvailableAt(env, me.id, now);
		if (at)
			throw new ApiError(429, 'self_promo_cooldown', 'One Show & Tell every 48 hours.', {
				'x-available-at': String(at)
			});
	}
	const linkChanged = (input.link ?? null) !== (p.link_url ?? null);
	const edited = now - p.created_at > EDIT_GRACE_MS ? now : null;
	// With uploads switched off the editor can't show images, so an edit leaves them as they are.
	const uploads = uploadsEnabled(env);
	const words = await moderationWordLists(env);
	const before = uploads ? await postMediaKeys(env, p.id) : [];
	const statements: D1PreparedStatement[] = [];
	if (p.type === 'build') {
		statements.push(
			env.DB.prepare(
				'INSERT INTO post_revisions (id, post_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)'
			).bind(ulid(now), p.id, p.title, p.body, now)
		);
	}
	statements.push(
		env.DB.prepare(
			`UPDATE posts SET title = ?, body = ?, body_masked = ?, body_html = ?, body_html_masked = ?, flair = ?,
			        link_url = ?, link_meta = CASE WHEN ? THEN NULL ELSE link_meta END,
			        is_mature = ?, ai_assisted = ?, feedback_mode = ?,
			        images = CASE WHEN ? THEN ? ELSE images END, body_hash = ?,
			        edited_at = COALESCE(?, edited_at), moderation_version = moderation_version + 1,
			        community_flair_id = ?
			  WHERE id = ? AND author_id = ?`
		).bind(
			input.title,
			input.body,
			maskText(input.body, new Set(words.masked)),
			renderMarkdown(input.body, { mask: false, extraWords: words.always }),
			renderMarkdown(input.body, { mask: true, extraWords: words.masked }),
			input.flair,
			input.link,
			linkChanged ? 1 : 0,
			input.isMature ? 1 : 0,
			input.aiAssisted ? 1 : 0,
			input.feedbackMode,
			uploads ? 1 : 0,
			JSON.stringify(input.images),
			await contentHash(input, input.type === 'build' || input.flair === 'show_and_tell'),
			edited,
			input.communityFlairId,
			p.id,
			me.id
		)
	);
	if (input.build) {
		statements.push(
			env.DB.prepare(
				'UPDATE builds SET name = ?, one_liner = ?, cover_key = CASE WHEN ? THEN ? ELSE cover_key END, build_status = ?, links = ?, stack = ? WHERE post_id = ?'
			).bind(
				input.build.name,
				input.build.oneLiner,
				uploads ? 1 : 0,
				input.build.coverKey ?? null,
				input.build.status,
				JSON.stringify(input.build.links),
				JSON.stringify(input.build.stack),
				p.id
			)
		);
	}
	await env.DB.batch(statements);
	// Images the edit took out are deleted once nothing else uses them.
	if (before.length) {
		const kept = new Set(await postMediaKeys(env, p.id));
		const dropped = before.filter((k) => !kept.has(k));
		if (dropped.length) waitUntil(releaseMedia(env, me.id, dropped).catch(() => 0));
	}
	const link = input.link;
	waitUntil(
		reviewContent(env, `post:${p.id}`).then(async () => {
			// A changed link gets a fresh preview once the edit passes review.
			if (!linkChanged || !link) return;
			const live = await env.DB.prepare(
				"SELECT 1 FROM posts WHERE id = ? AND status = 'live' AND link_url = ? AND NOT EXISTS (SELECT 1 FROM moderation_backlog WHERE target = ?)"
			)
				.bind(p.id, link, 'post:' + p.id)
				.first();
			if (live) await refreshLinkMeta(env, p.id, link);
		})
	);
	return { id: p.id, url: postUrl(p), editedAt: edited };
}

/** Deleting leaves a stub; comments stay readable (build-spec › Post page states). */
export async function deletePost(env: Env, me: Actor, id: string) {
	const p = await loadOwnPost(env, me, id);
	const images = await postMediaKeys(env, p.id);
	const listed = await env.DB.prepare(
		'SELECT listed, news_item_id, quote_of, repost FROM posts WHERE id = ?'
	)
		.bind(p.id)
		.first<{
			listed: number;
			news_item_id: string | null;
			quote_of: string | null;
			repost: number;
		}>();
	const statements = [
		env.DB.prepare(
			"UPDATE posts SET status = 'deleted', title = NULL, body = '', body_masked = '', body_html = '', body_html_masked = '', images = '[]', link_url = NULL, link_meta = NULL, hub_id = NULL WHERE id = ?"
		).bind(p.id),
		// Nothing is left to review: open reports and AI review flags close with the post.
		...closeTargetStatements(env.DB, 'post:' + p.id)
	];
	if (listed?.news_item_id && !listed.repost && p.status === 'live')
		statements.push(
			env.DB.prepare(
				'UPDATE news_items SET discussion_count = max(0, discussion_count - 1) WHERE id = ?'
			).bind(listed.news_item_id)
		);
	if (listed?.quote_of && p.status === 'live')
		statements.push(
			env.DB.prepare('UPDATE posts SET repost_count = max(0, repost_count - 1) WHERE id = ?').bind(
				listed.quote_of
			)
		);
	if (p.type === 'build') {
		statements.push(
			env.DB.prepare(
				"UPDATE builder_requests SET status = 'declined', note = 'Build deleted' WHERE post_id = ? AND status = 'open'"
			).bind(p.id)
		);
		// Featured slots and the feedback queue free up; career entries drop the chip.
		statements.push(
			env.DB.prepare(
				'UPDATE builds SET featured_order = NULL, queued_at = NULL WHERE post_id = ?'
			).bind(p.id),
			env.DB.prepare('DELETE FROM career_entry_builds WHERE build_id = ?').bind(p.id),
			env.DB.prepare('DELETE FROM ship_friday WHERE build_id = ? AND rank IS NULL').bind(p.id)
		);
		if (p.status === 'live' && listed?.listed) statements.push(buildCountStatement(env, me.id, -1));
	}
	await env.DB.batch(statements);
	if (p.type === 'build') await refreshProgress(env, me.id);
	// Its images are deleted from storage once nothing else uses them (media/release.ts).
	if (images.length) await releaseMedia(env, me.id, images).catch(() => 0);
	return { ok: true };
}
