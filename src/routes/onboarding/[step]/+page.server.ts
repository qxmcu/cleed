import { env } from 'cloudflare:workers';
import { error, redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { importableRepos, LAST_STEP, pendingPrefill, suggestions } from '#lib/server/onboarding.ts';
import { suggestHandle } from '#lib/shared/handle.ts';
import { turnstileFor } from '#lib/server/turnstile.ts';
import { INTEREST_TOPICS } from '#lib/shared/interests.ts';
import { asActor, buildPosting } from '#lib/server/permissions.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, request, url }) => {
	const step = Number(params.step);
	if (!Number.isInteger(step) || step < 1 || step > LAST_STEP)
		error(404, { code: 'not_found', message: 'This page wandered off.' });
	const me = locals.me;

	if (step === 1) {
		if (me)
			redirect(
				303,
				me.status === 'onboarding' ? `/onboarding/${Math.min(me.onboardingStep, LAST_STEP)}` : '/'
			);
		const pending = await pendingPrefill(env, request);
		if (!pending) redirect(303, '/signin?error=expired');
		return {
			view: 'about' as const,
			step,
			prefill: {
				handle: suggestHandle(pending.handle),
				displayName: (pending.name ?? pending.handle ?? '').slice(0, 50)
			},
			emailMatch: pending.emailMatch
				? { existing: pending.emailMatch, current: pending.provider }
				: null
		};
	}

	if (!me) redirect(303, '/signin');
	if (me.status !== 'onboarding') redirect(303, '/');
	if (step > me.onboardingStep)
		redirect(303, `/onboarding/${Math.min(me.onboardingStep, LAST_STEP)}`);
	const db = new Db(env.DB);

	if (step === 2) {
		const picked = await db.all<{ topic: string }>(
			'SELECT topic FROM interests WHERE user_id = ?',
			me.id
		);
		return {
			view: 'prefs' as const,
			step,
			topics: INTEREST_TOPICS.map((t) => ({ ...t })),
			picked: picked.map((p) => p.topic),
			adult: me.ageBand === '18+',
			prefs: {
				swearMask: me.prefs.swearMask ?? true,
				personalise: me.prefs.personalise === true,
				showMature: me.prefs.showMature === true
			},
			theme: locals.theme
		};
	}
	if (step === 3) {
		const actor = await asActor(env, me);
		const canPost = buildPosting(actor) !== 'no';
		const [grant, linked] = await Promise.all([
			canPost ? importableRepos(env, request, me).catch(() => null) : null,
			// Providers that can re-check repos once the 30-minute import grant has run out.
			db.all<{ provider: 'github' | 'gitlab' }>(
				"SELECT provider FROM identities WHERE user_id = ? AND provider IN ('github', 'gitlab')",
				me.id
			)
		]);
		return {
			view: 'builds' as const,
			step,
			isBuilder: me.isBuilder,
			canPost,
			repoError: url.searchParams.get('error'),
			repoProviders: linked.map((l) => l.provider),
			provider: grant?.provider ?? null,
			repos: (grant?.repos ?? []).map((r) => ({
				name: r.name,
				description: r.description,
				language: r.language,
				topics: r.topics,
				url: r.url
			})),
			needsAck: !(await db.first(
				"SELECT 1 FROM consents WHERE user_id = ? AND type = 'content_ack' LIMIT 1",
				me.id
			))
		};
	}
	if (step === 4) return { view: 'follow' as const, step, ...(await suggestions(db, me)) };

	const builds = await db.all<{ id: string; name: string; one_liner: string; links: string }>(
		`SELECT p.id, b.name, b.one_liner, b.links FROM posts p INDEXED BY posts_author_created JOIN builds b ON b.post_id = p.id
		  WHERE p.author_id = ? AND p.type = 'build' AND p.listed = 0 AND p.status = 'live' ORDER BY p.created_at DESC LIMIT 10`,
		me.id
	);
	return {
		view: 'first' as const,
		step,
		builds: builds.map((b) => ({
			id: b.id,
			name: b.name,
			oneLiner: b.one_liner,
			repo: (JSON.parse(b.links) as { repo?: string }).repo ?? null
		})),
		needsAck: !(await db.first(
			"SELECT 1 FROM consents WHERE user_id = ? AND type = 'content_ack' LIMIT 1",
			me.id
		)),
		humanCheck: turnstileFor(env, me)
	};
};
