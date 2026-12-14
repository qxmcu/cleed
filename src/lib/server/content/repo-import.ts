// Importing GitHub/GitLab repos as builds: onboarding step 3 and Settings › Connections ›
// Re-import. Reads the 30-minute import grant; never stores the provider token.
import { ApiError, errors } from '../errors.ts';
import { ulid } from '../../shared/ulid.ts';
import { slugify } from '../../shared/slug.ts';
import { consentStatement, latestConsent } from '../consent.ts';
import { asActor, buildPosting } from '../permissions.ts';
import { importableRepos, MAX_IMPORTS } from '../onboarding.ts';
import { contentHash, ONE_LINER_MAX, postUrl } from './posts.ts';
import type { SessionUser } from '../auth/session.ts';

/** Repo URLs the member has already imported as builds. */
export async function importedRepoUrls(env: Env, userId: string): Promise<Set<string>> {
	const rows = await env.DB.prepare(
		`SELECT json_extract(b.links, '$.repo') AS repo FROM posts p INDEXED BY posts_author_created
		   JOIN builds b ON b.post_id = p.id
		  WHERE p.author_id = ? AND p.type = 'build' AND p.status != 'deleted' LIMIT 500`
	)
		.bind(userId)
		.all<{ repo: string | null }>();
	return new Set(rows.results.flatMap((r) => (r.repo ? [r.repo] : [])));
}

export async function importRepoBuilds(
	env: Env,
	request: Request,
	me: SessionUser,
	rawPicks: unknown,
	contentAck: boolean
) {
	const picks = Array.isArray(rawPicks) ? (rawPicks as Record<string, unknown>[]) : [];
	if (!picks.length)
		throw errors.badRequest('Pick at least one repo, or skip this step.', 'builds_required');
	if (picks.length > MAX_IMPORTS)
		throw errors.badRequest(
			`Import up to ${MAX_IMPORTS} builds now; add more later.`,
			'builds_max'
		);
	const actor = await asActor(env, me);
	// Under-18 members post builds only once they are Builders (permissions matrix).
	if (buildPosting(actor) === 'no')
		throw new ApiError(
			403,
			'builds_teen',
			'Members under 18 can post builds once they are verified as a Builder.'
		);
	const queue = !actor.isBuilder && actor.role !== 'admin' && !actor.isCommunityMod;
	if (queue && picks.length > 1)
		throw new ApiError(
			403,
			'builder_queue_used',
			'Members can submit one build for review. Become a Builder to post more.'
		);
	const ack = await latestConsent(env, me.id, 'content_ack');
	if (!ack && !contentAck)
		throw new ApiError(
			428,
			'content_ack_required',
			'Please read and accept the posting notice first.'
		);
	const available = await importableRepos(env, request, me);
	if (!available)
		throw new ApiError(
			410,
			'import_expired',
			'The repo list timed out. Add builds from the editor instead.'
		);
	const byName = new Map(available.repos.map((repo) => [repo.name, repo]));
	const imported = await importedRepoUrls(env, me.id);
	const now = Date.now();
	const statements: D1PreparedStatement[] = [];
	const created: { id: string; url: string; name: string }[] = [];
	let n = 0;
	for (const pick of picks) {
		const repo = typeof pick.repo === 'string' ? byName.get(pick.repo) : undefined;
		if (!repo) throw errors.badRequest('That repo is not in your public list.', 'repo');
		if (imported.has(repo.url))
			throw new ApiError(409, 'already_imported', `${repo.name} is already a build.`);
		const name = typeof pick.name === 'string' && pick.name.trim() ? pick.name.trim() : repo.name;
		const oneLiner = (
			typeof pick.oneLiner === 'string' ? pick.oneLiner : (repo.description ?? '')
		).trim();
		if ([...name].length > 60)
			throw errors.badRequest('Names are up to 60 characters.', 'name_too_long');
		if (!oneLiner) throw errors.badRequest('Add a one-liner for each build.', 'one_liner_required');
		if ([...oneLiner].length > ONE_LINER_MAX)
			throw errors.badRequest(
				`One-liners are up to ${ONE_LINER_MAX} characters.`,
				'one_liner_too_long'
			);
		const rawStack = Array.isArray(pick.stack)
			? pick.stack
			: [repo.language, ...repo.topics].filter(Boolean);
		const stack = [
			...new Set(
				rawStack
					.map((s) => (typeof s === 'string' ? s.trim().toLowerCase() : ''))
					.filter((s) => /^[a-z0-9+#.\- ]{1,30}$/.test(s))
			)
		].slice(0, 10);
		const id = ulid(now + n);
		const slug = slugify(name);
		const status = queue ? 'held' : 'live';
		statements.push(
			env.DB.prepare(
				`INSERT INTO posts (id, author_id, type, flair, status, held_reason, last_activity_at, created_at, listed, newcomer, slug, body_hash)
				 VALUES (?, ?, 'build', 'show_and_tell', ?, ?, ?, ?, 0, ?, ?, ?)`
			).bind(
				id,
				me.id,
				status,
				queue ? 'builder_queue' : null,
				now,
				now + n,
				me.postCount + n < 3 ? 1 : 0,
				slug,
				await contentHash({ title: name, body: '' }, true)
			),
			env.DB.prepare(
				`INSERT INTO builds (post_id, name, one_liner, build_status, links, stack, created_at) VALUES (?, ?, ?, 'wip', ?, ?, ?)`
			).bind(id, name, oneLiner, JSON.stringify({ repo: repo.url }), JSON.stringify(stack), now)
		);
		if (queue)
			statements.push(
				env.DB.prepare(
					'INSERT INTO builder_requests (id, user_id, post_id, created_at) VALUES (?, ?, ?, ?)'
				).bind(ulid(now), me.id, id, now)
			);
		created.push({ id, url: postUrl({ id, slug, type: 'build' }), name });
		n++;
	}
	if (
		queue &&
		(await env.DB.prepare(
			"SELECT 1 FROM builder_requests WHERE user_id = ? AND status = 'open' LIMIT 1"
		)
			.bind(me.id)
			.first())
	) {
		throw new ApiError(
			403,
			'builder_queue_used',
			'Your build is already waiting for review. Become a Builder to post more.'
		);
	}
	statements.push(
		env.DB.prepare('UPDATE users SET post_count = post_count + ? WHERE id = ?').bind(n, me.id)
	);
	if (!ack)
		statements.push(
			await consentStatement(env, request, me.id, 'content_ack', 'given', 'dialog', now)
		);
	return { statements, created, queue };
}
