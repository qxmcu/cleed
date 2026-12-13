// Builder verification by bio code or site tag (build-spec › Key user flow 4).
// - Behance, Dribbble, itch.io: Cleed shows a code like `cleed-7Q2K`; the member adds it to their
//   bio and taps Check now; a GitHub Actions job fetches the profile page (Worker CPU and IP
//   limits make those sites a poor fit for a request handler) and reports back.
// - Personal site: `<meta name="cleed-verify" content="cleed-7Q2K">`, checked at once by the
//   Worker's safe fetcher (https only, private addresses blocked, 3 s, 100 KB, 2 redirects).
// The code is derived from the member, method and URL, so nothing is stored until Check now.
import { ApiError } from '../errors.ts';
import { keyedHash } from '../keys.ts';
import { ulid } from '../../shared/ulid.ts';
import { consentStatement } from '../consent.ts';
import { notify } from '../notify/notify.ts';
import { meta, safeFetchHtml, urlAllowed } from './unfurl.ts';
import type { SessionUser } from '../auth/session.ts';

export const CHECK_METHODS = ['behance', 'dribbble', 'itchio', 'site'] as const;
export type CheckMethod = (typeof CHECK_METHODS)[number];
export const METHOD_NAMES: Record<CheckMethod, string> = {
	behance: 'Behance',
	dribbble: 'Dribbble',
	itchio: 'itch.io',
	site: 'Personal site'
};
/** Checks a member may start per day (each one is an outbound fetch). */
export const CHECKS_PER_DAY = 10;

const PROFILE: Record<Exclude<CheckMethod, 'site'>, RegExp> = {
	behance: /^https:\/\/(www\.)?behance\.net\/[A-Za-z0-9_-]{2,40}\/?$/,
	dribbble: /^https:\/\/dribbble\.com\/[A-Za-z0-9_-]{2,40}\/?$/,
	itchio: /^https:\/\/[a-z0-9-]{2,40}\.itch\.io\/?$/
};

const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);

export function isMethod(v: unknown): v is CheckMethod {
	return typeof v === 'string' && (CHECK_METHODS as readonly string[]).includes(v);
}

/** The profile or site URL in a canonical form, or null when it isn't one we check. */
export function normaliseTarget(method: CheckMethod, raw: string): string | null {
	const s = raw.trim();
	if (s.length > 300) return null;
	if (method === 'site') {
		const u = urlAllowed(s);
		if (!u) return null;
		u.hash = '';
		return u.toString();
	}
	return PROFILE[method].test(s) ? s.replace(/\/$/, '') : null;
}

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ';

/** A stable 4-character code for this member, method and URL, e.g. cleed-7Q2K. */
export async function checkCode(env: Env, userId: string, method: CheckMethod, target: string) {
	const hex = await keyedHash(env.DATA_KEY, 'code', `builder:${userId}:${method}:${target}`);
	let out = '';
	for (let i = 0; i < 4; i++) out += ALPHABET[parseInt(hex.slice(i * 2, i * 2 + 2), 16) % 30];
	return `cleed-${out}`;
}

/** Finds the code as a whole word in fetched text (bio pages) or in the site's meta tag. */
export function pageHasCode(method: CheckMethod, html: string, code: string): boolean {
	if (method === 'site') return meta(html, 'cleed-verify') === code;
	return new RegExp(`(^|[^A-Za-z0-9-])${code}($|[^A-Za-z0-9-])`).test(html);
}

export type CheckView = {
	id: string;
	method: CheckMethod;
	targetUrl: string;
	code: string;
	status: 'pending' | 'passed' | 'failed';
	detail: string | null;
	createdAt: number;
	checkedAt: number | null;
};

export async function latestChecks(env: Env, userId: string): Promise<CheckView[]> {
	const rows = await env.DB.prepare(
		`SELECT id, method, target_url, code, status, detail, created_at, checked_at
		   FROM builder_checks INDEXED BY builder_checks_user WHERE user_id = ?
		  ORDER BY created_at DESC LIMIT 5`
	)
		.bind(userId)
		.all<{
			id: string;
			method: CheckMethod;
			target_url: string;
			code: string;
			status: CheckView['status'];
			detail: string | null;
			created_at: number;
			checked_at: number | null;
		}>();
	return rows.results.map((r) => ({
		id: r.id,
		method: r.method,
		targetUrl: r.target_url,
		code: r.code,
		status: r.status,
		detail: r.detail,
		createdAt: r.created_at,
		checkedAt: r.checked_at
	}));
}

async function makeBuilder(env: Env, userId: string, method: CheckMethod, now: number) {
	await env.DB.prepare(
		'UPDATE users SET is_builder = 1, builder_method = ?, updated_at = ? WHERE id = ? AND is_builder = 0'
	)
		.bind(method, now, userId)
		.run();
}

/**
 * Check now. Needs the builder_fetch consent ticked for this check. A site is fetched at once;
 * a bio page is queued for the Actions job (at most one open check per member).
 */
export async function runCheck(
	env: Env,
	request: Request,
	me: SessionUser,
	input: { method: unknown; url: unknown; consent: unknown },
	now = Date.now()
): Promise<CheckView> {
	if (me.isBuilder) throw fail('already_builder', 'You’re already a Builder.', 409);
	if (!isMethod(input.method)) throw fail('method', 'Pick how to verify.');
	const method = input.method;
	const target = typeof input.url === 'string' ? normaliseTarget(method, input.url) : null;
	if (!target)
		throw fail(
			'url',
			method === 'site'
				? 'Use your site’s https:// address.'
				: `Use your ${METHOD_NAMES[method]} profile address.`
		);
	if (input.consent !== true)
		throw fail('consent_required', 'Tick the box so Cleed can read the page once.', 428);

	const today = await env.DB.prepare(
		'SELECT COUNT(*) AS n FROM builder_checks INDEXED BY builder_checks_user WHERE user_id = ? AND created_at > ?'
	)
		.bind(me.id, now - 86_400_000)
		.first<{ n: number }>();
	if ((today?.n ?? 0) >= CHECKS_PER_DAY)
		throw fail('too_many_checks', 'That’s a lot of checks for one day. Try again tomorrow.', 429);
	if (method !== 'site') {
		const open = await env.DB.prepare(
			"SELECT 1 FROM builder_checks INDEXED BY builder_checks_user WHERE user_id = ? AND status = 'pending' LIMIT 1"
		)
			.bind(me.id)
			.first();
		if (open)
			throw fail(
				'check_pending',
				'Your last check is still waiting. It runs within 15 minutes.',
				409
			);
	}

	const code = await checkCode(env, me.id, method, target);
	const id = ulid(now);
	let status: CheckView['status'] = 'pending';
	let detail: string | null = null;
	if (method === 'site') {
		const page = await safeFetchHtml(env, target);
		if (!page) detail = 'We couldn’t open that page over https.';
		else if (pageHasCode('site', page.html, code)) status = 'passed';
		else detail = 'The page opened, but the cleed-verify tag wasn’t in it.';
		if (status !== 'passed') status = 'failed';
	}
	await env.DB.batch([
		await consentStatement(env, request, me.id, 'builder_fetch', 'given', 'checkbox', now),
		env.DB.prepare(
			`INSERT INTO builder_checks (id, user_id, method, target_url, code, status, detail, checked_at, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		).bind(id, me.id, method, target, code, status, detail, method === 'site' ? now : null, now)
	]);
	if (status === 'passed') await makeBuilder(env, me.id, method, now);
	return {
		id,
		method,
		targetUrl: target,
		code,
		status,
		detail,
		createdAt: now,
		checkedAt: method === 'site' ? now : null
	};
}

/** For the Actions job: open bio checks, oldest first. */
export async function pendingChecks(env: Env, limit = 25) {
	const rows = await env.DB.prepare(
		`SELECT id, method, target_url, code FROM builder_checks INDEXED BY builder_checks_status
		  WHERE status = 'pending' ORDER BY created_at LIMIT ?`
	)
		.bind(limit)
		.all<{ id: string; method: CheckMethod; target_url: string; code: string }>();
	return rows.results.map((r) => ({ id: r.id, method: r.method, url: r.target_url, code: r.code }));
}

/** For the Actions job: record what it found and tell the member. */
export async function recordResults(
	env: Env,
	results: { id: string; found: boolean; reachable: boolean }[],
	now = Date.now()
) {
	let passed = 0;
	for (const r of results.slice(0, 25)) {
		const row = await env.DB.prepare(
			"SELECT user_id, method, code FROM builder_checks WHERE id = ? AND status = 'pending'"
		)
			.bind(r.id)
			.first<{ user_id: string; method: CheckMethod; code: string }>();
		if (!row) continue;
		const detail = r.found
			? null
			: r.reachable
				? `The page opened, but ${row.code} wasn’t in it.`
				: 'We couldn’t open that page.';
		await env.DB.prepare(
			'UPDATE builder_checks SET status = ?, detail = ?, checked_at = ? WHERE id = ?'
		)
			.bind(r.found ? 'passed' : 'failed', detail, now, r.id)
			.run();
		if (r.found) {
			passed++;
			await makeBuilder(env, row.user_id, row.method, now);
		}
		await notify(env, {
			userId: row.user_id,
			type: 'builder_status',
			target: `builder_check:${r.id}`,
			text: r.found
				? `You’re a Builder now. You can remove ${row.code} from your ${METHOD_NAMES[row.method]} bio.`
				: `We couldn’t find ${row.code} on your ${METHOD_NAMES[row.method]} profile.`,
			url: '/verify-builder'
		}).catch(() => {});
	}
	return { recorded: results.length, passed };
}
