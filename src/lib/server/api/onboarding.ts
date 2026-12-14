// POST /api/onboarding/:step and GET /api/handles/check (build-spec › API › Onboarding).
import { Hono } from 'hono';
import { notify } from '../notify/notify.ts';
import { prefsPatchStatement } from '../prefs.ts';
import type { ApiEnv } from './app.ts';
import { jsonBody } from './app.ts';
import { ApiError, errors } from '../errors.ts';
import { enforceRateLimit } from '../ratelimit.ts';
import { clientIp, clearCookie } from '../http.ts';
import { rotateCsrfOnSignIn } from '../csrf.ts';
import { handleProblem } from '../../shared/handle.ts';
import { INTERESTS_MAX, isInterest } from '../../shared/interests.ts';
import { consentStatement, latestConsent } from '../consent.ts';
import { asActor } from '../permissions.ts';
import {
	advance,
	handleAvailable,
	IMPORT_COOKIE,
	LAST_STEP,
	submitStep1,
	type Step1Input
} from '../onboarding.ts';
import { importRepoBuilds } from '../content/repo-import.ts';
import {
	afterPublish,
	containsLink,
	contentHash,
	createPost,
	postUrl,
	selfPromoAvailableAt
} from '../content/posts.ts';
import { maskText } from '../content/swears.ts';
import { renderMarkdown } from '../content/markdown.ts';
import type { SessionUser } from '../auth/session.ts';
import { canPostLinks } from '../permissions.ts';
import { firstPostHumanCheck, readTurnstileToken } from '../turnstile.ts';
import { buildCountStatement, recomputeBuildScore, refreshProgress } from '../content/builds.ts';

const THEMES = ['dark', 'paper', 'system'] as const;

function requireOnboarding(me: SessionUser | null, step: number): SessionUser {
	if (!me) throw errors.unauthorized();
	if (me.status !== 'onboarding')
		throw new ApiError(409, 'onboarding_done', 'Your account is already set up.');
	if (step > me.onboardingStep)
		throw new ApiError(409, 'step_order', 'Finish the earlier steps first.');
	return me;
}

const nextUrl = (step: number) => (step > LAST_STEP ? '/' : `/onboarding/${step}`);

export function onboardingRoutes() {
	const r = new Hono<ApiEnv>();

	r.get('/handles/check', async (c) => {
		await enforceRateLimit(c.env.RL_READ_IP, `ip:${clientIp(c.req.raw)}`);
		const h = (c.req.query('h') ?? '').trim();
		const problem = handleProblem(h);
		if (problem === 'format') return c.json({ handle: h, available: false, reason: 'format' });
		if (problem === 'reserved') return c.json({ handle: h, available: false, reason: 'taken' });
		const me = c.get('me');
		if (me && me.handle.toLowerCase() === h.toLowerCase())
			return c.json({ handle: h, available: true });
		const ok = await handleAvailable(c.get('db'), h);
		return c.json({ handle: h, available: ok, ...(ok ? {} : { reason: 'taken' }) });
	});

	r.post('/onboarding/:step', async (c) => {
		const step = Number(c.req.param('step'));
		if (!Number.isInteger(step) || step < 1 || step > LAST_STEP) throw errors.notFound();
		const db = c.get('db');
		const env = c.env;
		const body = await jsonBody<Record<string, unknown>>(c.req.raw);

		if (step === 1) {
			await enforceRateLimit(env.RL_AUTH, `ip:${clientIp(c.req.raw)}`);
			if (c.get('me')) throw new ApiError(409, 'signed_in', 'You are already signed in.');
			const result = await submitStep1(env, db, c.req.raw, body as Step1Input);
			const res = result.ok
				? Response.json({ next: result.next }, { status: 201 })
				: Response.json({ error: { code: result.code, message: result.message } }, { status: 403 });
			for (const cookie of result.cookies) res.headers.append('set-cookie', cookie);
			return rotateCsrfOnSignIn(res);
		}

		const me = requireOnboarding(c.get('me'), step);
		const skip = body.skip === true;

		if (step === 2 && !skip) {
			const interests = Array.isArray(body.interests) ? [...new Set(body.interests)] : [];
			if (!interests.every((t): t is string => typeof t === 'string' && isInterest(t)))
				throw errors.badRequest('Unknown interest.', 'interests');
			if (interests.length < 3)
				throw errors.badRequest('Pick at least 3 interests.', 'interests_min');
			if (interests.length > INTERESTS_MAX)
				throw errors.badRequest(`Pick up to ${INTERESTS_MAX} interests.`, 'interests_max');
			const theme = body.theme;
			if (theme !== undefined && !(THEMES as readonly unknown[]).includes(theme))
				throw errors.badRequest('Unknown theme.', 'theme');
			if (typeof body.swearMask !== 'boolean')
				throw errors.badRequest('Choose whether to mask swear words.', 'swear_mask');
			const personalise = body.personalisation === true;
			const mature = body.matureContent === true;
			// Teens: no behavioural personalisation, no Mature, swear masking always on.
			if (me.ageBand !== '18+' && (personalise || mature || body.swearMask === false))
				throw errors.forbidden('That setting is for adults only.');
			const statements: D1PreparedStatement[] = [
				env.DB.prepare('DELETE FROM interests WHERE user_id = ?').bind(me.id),
				...interests.map((t) =>
					env.DB.prepare('INSERT INTO interests (user_id, topic) VALUES (?, ?)').bind(me.id, t)
				),
				prefsPatchStatement(env.DB, me.id, {
					swearMask: body.swearMask,
					personalise,
					showMature: mature
				}),
				env.DB.prepare('UPDATE users SET theme = COALESCE(?, theme) WHERE id = ?').bind(
					(theme as string | undefined) ?? null,
					me.id
				)
			];
			// Optional consents are recorded only when the member ticks them, and only when they change.
			for (const [type, on, was] of [
				['personalisation', personalise, me.prefs.personalise === true],
				['mature_content', mature, me.prefs.showMature === true]
			] as const) {
				if (on !== was)
					statements.push(
						await consentStatement(env, c.req.raw, me.id, type, on ? 'given' : 'withdrawn')
					);
			}
			statements.push(advance(env, me.id, 3));
			await env.DB.batch(statements);
			return c.json({ next: nextUrl(3) });
		}

		if (step === 3 && !skip) {
			const { statements, created, queue } = await importRepoBuilds(
				env,
				c.req.raw,
				me,
				body.builds,
				body.contentAck === true
			);
			statements.push(advance(env, me.id, 4));
			await env.DB.batch(statements);
			const res = c.json({ next: nextUrl(4), builds: created, held: queue });
			res.headers.append('set-cookie', clearCookie(IMPORT_COOKIE));
			return res;
		}

		if (step === 4 && !skip) {
			const ids = (v: unknown) =>
				Array.isArray(v)
					? [
							...new Set(
								v.filter(
									(x): x is string => typeof x === 'string' && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(x)
								)
							)
						]
					: [];
			const people = ids(body.follow).filter((id) => id !== me.id);
			const communities = ids(body.join);
			if (people.length > 9 || communities.length > 3) throw errors.badRequest();
			const statements: D1PreparedStatement[] = [];
			// Same effects as Follow anywhere else: counters move and the person hears about it.
			for (const id of people) {
				statements.push(
					env.DB.prepare(
						`INSERT OR IGNORE INTO follows (follower_id, followee_type, followee_id)
						 SELECT ?, 'user', id FROM users WHERE id = ? AND status = 'active'`
					).bind(me.id, id),
					env.DB.prepare(
						'UPDATE users SET follower_count = follower_count + 1 WHERE id = ? AND changes() > 0'
					).bind(id)
				);
			}
			if (people.length)
				statements.push(
					env.DB.prepare(
						`UPDATE users SET following_count = (
						   SELECT count(*) FROM follows WHERE follower_id = ?1 AND followee_type = 'user'
						 ) WHERE id = ?1`
					).bind(me.id)
				);
			for (const id of communities) {
				statements.push(
					env.DB.prepare(
						`INSERT OR IGNORE INTO community_members (community_id, user_id)
						 SELECT id, ? FROM communities WHERE id = ? AND archived = 0`
					).bind(me.id, id),
					env.DB.prepare(
						`UPDATE communities SET member_count = (SELECT COUNT(*) FROM community_members WHERE community_id = ?1) WHERE id = ?1`
					).bind(id)
				);
			}
			statements.push(advance(env, me.id, 5));
			const results = await env.DB.batch(statements);
			const followed = people.filter((_, i) => results[i * 2]?.meta.changes);
			if (followed.length)
				c.executionCtx.waitUntil(
					Promise.allSettled(
						followed.map((id) =>
							notify(env, {
								userId: id,
								type: 'follow',
								actorId: me.id,
								target: `user:${me.handle}`,
								groupKey: 'follow',
								text: `${me.displayName} followed you`,
								url: `/@${me.handle}`
							})
						)
					)
				);
			return c.json({ next: nextUrl(5) });
		}

		if (step === 5) {
			const kind = skip ? 'skip' : body.kind;
			let url = '/';
			if (kind === 'launch' || kind === 'hi') {
				const actor = await asActor(env, me);
				const text = typeof body.body === 'string' ? body.body.replace(/\r\n/g, '\n').trim() : '';
				if (kind === 'hi') {
					if (!text) throw errors.badRequest('Write something first.', 'body_required');
					const created = await createPost(
						env,
						c.req.raw,
						actor,
						{
							type: 'post',
							title: null,
							body: text,
							flair: 'discussion',
							communityId: null,
							communityFlairId: null,
							alsoMain: true,
							hubId: null,
							isMature: false,
							aiAssisted: false,
							feedbackMode: null,
							link: null,
							images: [],
							build: null,
							contentAck: body.contentAck === true,
							newsItemId: null,
							quoteOf: null,
							turnstileToken: readTurnstileToken(body.turnstileToken)
						},
						(p) => c.executionCtx.waitUntil(p)
					);
					url = created.url;
				} else {
					const postId = typeof body.postId === 'string' ? body.postId : '';
					const post = await db.first<{
						id: string;
						slug: string;
						status: string;
						listed: number;
						name: string;
					}>(
						`SELECT p.id, p.slug, p.status, p.listed, b.name FROM posts p JOIN builds b ON b.post_id = p.id
						 WHERE p.id = ? AND p.author_id = ? AND p.type = 'build'`,
						postId,
						me.id
					);
					if (!post) throw errors.notFound();
					if (post.listed)
						throw new ApiError(409, 'already_launched', 'That build is already launched.');
					if ([...text].length > 20_000)
						throw errors.badRequest("That's over 20,000 characters.", 'body_too_long');
					if (
						containsLink({ body: text, title: null, link: null, build: null }) &&
						!canPostLinks(actor)
					) {
						throw new ApiError(
							403,
							'link_blocked',
							'New accounts can add links after their first 24 hours.'
						);
					}
					const ack = await latestConsent(env, me.id, 'content_ack');
					if (!ack && body.contentAck !== true)
						throw new ApiError(
							428,
							'content_ack_required',
							'Please read and accept the posting notice first.'
						);
					const at = await selfPromoAvailableAt(env, me.id);
					if (at)
						throw new ApiError(429, 'self_promo_cooldown', 'One Show & Tell every 48 hours.', {
							'x-available-at': String(at)
						});
					const humanCheck = await firstPostHumanCheck(
						env,
						me,
						readTurnstileToken(body.turnstileToken),
						clientIp(c.req.raw)
					);
					const holdIt = humanCheck === 'unverified' && post.status === 'live';
					const now = Date.now();
					const statements: D1PreparedStatement[] = [
						env.DB.prepare(
							`UPDATE posts SET listed = 1, body = ?, body_masked = ?, body_html = ?, body_html_masked = ?,
							        body_hash = ?, created_at = ?, last_activity_at = ? WHERE id = ?`
						).bind(
							text,
							maskText(text),
							renderMarkdown(text, { mask: false }),
							renderMarkdown(text, { mask: true }),
							await contentHash({ title: post.name, body: text }, true),
							now,
							now,
							post.id
						)
					];
					if (!ack)
						statements.push(
							await consentStatement(env, c.req.raw, me.id, 'content_ack', 'given', 'dialog', now)
						);
					if (humanCheck)
						statements.push(
							env.DB.prepare(
								'UPDATE users SET human_check = ? WHERE id = ? AND human_check IS NULL'
							).bind(humanCheck, me.id)
						);
					if (post.status === 'live' && !holdIt)
						statements.push(buildCountStatement(env, me.id, 1));
					if (holdIt)
						statements.push(
							env.DB.prepare(
								"UPDATE posts SET status = 'held', held_reason = 'human_check' WHERE id = ?"
							).bind(post.id)
						);
					await env.DB.batch(statements);
					url = postUrl({ id: post.id, slug: post.slug, type: 'build' });
					if (post.status === 'live' && !holdIt) {
						await recomputeBuildScore(env, post.id);
						c.executionCtx.waitUntil(refreshProgress(env, me.id));
						c.executionCtx.waitUntil(
							afterPublish(env, actor, {
								id: post.id,
								url,
								input: { type: 'build', title: null, body: text, link: null, build: null }
							})
						);
					}
				}
			} else if (kind !== 'skip') {
				throw errors.badRequest('Pick a first post or skip.', 'kind');
			}
			await env.DB.batch([
				env.DB.prepare(
					"UPDATE users SET status = 'active', onboarding_step = 6, updated_at = ? WHERE id = ? AND status = 'onboarding'"
				).bind(Date.now(), me.id)
			]);
			return c.json({ next: url, notifyPrompt: true });
		}

		// A skipped step 2–4.
		await advance(env, me.id, step + 1).run();
		return c.json({ next: nextUrl(step + 1) });
	});

	return r;
}
