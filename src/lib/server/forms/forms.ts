// Feedback forms (build-spec › Feedback forms). A build's author writes questions, shares
// /f/<slug> with anyone, reads the answers without names, and can turn them into an AI report
// (report-ai.ts) that they may share through a view-only /r/<token> link.
import { Db } from '../db.ts';
import { ApiError, errors } from '../errors.ts';
import { randomToken } from '../keys.ts';
import { clientIp } from '../http.ts';
import { canWrite, requireWriter } from '../permissions.ts';
import { enforceRateLimit, enforceWriteLimit } from '../ratelimit.ts';
import { verifyTurnstile, type TurnstileConfig } from '../turnstile.ts';
import type { SessionUser } from '../auth/session.ts';
import { ulid } from '../../shared/ulid.ts';
import {
	FORM_LIMITS,
	parseAnswers,
	parseFormMeta,
	parseQuestions,
	tally,
	type Answers,
	type Question,
	type ReportBody,
	type Tally
} from '../../shared/forms.ts';
import { REPORT_SYSTEM, reportPrompt, reportProvider, reserveReport } from './report-ai.ts';

const PAGE = 25;
const ID = /^[0-9A-Z]{26}$/;
const SLUG = /^[A-Za-z0-9_-]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{24}$/;

type FormRow = {
	id: string;
	slug: string;
	build_id: string;
	owner_id: string;
	title: string;
	intro: string;
	questions: string;
	status: 'open' | 'closed';
	response_count: number;
	created_at: number;
	build_name: string;
	build_slug: string;
};

// Every read joins the build: a form exists only while its build is live.
const FORM_SELECT = `SELECT f.*, b.name AS build_name, p.slug AS build_slug
	FROM feedback_forms f
	JOIN posts p ON p.id = f.build_id AND p.status = 'live'
	JOIN builds b ON b.post_id = f.build_id`;

const buildOf = (f: FormRow) => ({
	id: f.build_id,
	name: f.build_name,
	url: `/b/${f.build_id}/${f.build_slug}`
});

function formView(f: FormRow) {
	return {
		id: f.id,
		slug: f.slug,
		url: `/f/${f.slug}`,
		title: f.title,
		intro: f.intro,
		questions: JSON.parse(f.questions) as Question[],
		status: f.status,
		responseCount: f.response_count,
		createdAt: f.created_at,
		buildId: f.build_id,
		build: buildOf(f)
	};
}

async function ownForm(db: Db, me: SessionUser, id: string) {
	if (!ID.test(id)) throw errors.notFound();
	const f = await db.first<FormRow>(`${FORM_SELECT} WHERE f.id = ?`, id);
	// Someone else's form reads as missing, not forbidden: its id is not public.
	if (!f || f.owner_id !== me.id) throw errors.notFound();
	return f;
}

async function publicForm(db: Db, slug: string) {
	if (!SLUG.test(slug)) throw errors.notFound();
	const f = await db.first<FormRow>(`${FORM_SELECT} WHERE f.slug = ?`, slug);
	if (!f) throw errors.notFound();
	return f;
}

function readQuestions(raw: unknown) {
	const q = parseQuestions(raw);
	if (!q.ok) throw errors.badRequest(q.error, 'invalid_form');
	return q.value;
}

export async function createForm(
	env: Env,
	me: SessionUser | null,
	raw: Record<string, unknown>,
	now = Date.now()
) {
	const user = requireWriter(me, now);
	await enforceWriteLimit(env, user, now);
	const db = new Db(env.DB);
	const buildId = typeof raw.buildId === 'string' ? raw.buildId : '';
	if (!ID.test(buildId)) throw errors.notFound();
	const build = await db.first<{ author_id: string; forms: number; owned: number }>(
		`SELECT p.author_id,
		        (SELECT count(*) FROM feedback_forms WHERE build_id = p.id) AS forms,
		        (SELECT count(*) FROM feedback_forms WHERE owner_id = ?) AS owned
		   FROM posts p JOIN builds b ON b.post_id = p.id
		  WHERE p.id = ? AND p.type = 'build' AND p.status = 'live'`,
		user.id,
		buildId
	);
	if (!build) throw errors.notFound();
	if (build.author_id !== user.id)
		throw errors.forbidden('Only the build’s author can make forms for it.');
	if (build.forms >= FORM_LIMITS.perBuild)
		throw new ApiError(409, 'form_limit', `A build can have up to ${FORM_LIMITS.perBuild} forms.`);
	if (build.owned >= FORM_LIMITS.perOwner)
		throw new ApiError(409, 'form_limit', `You can have up to ${FORM_LIMITS.perOwner} forms.`);
	const meta = parseFormMeta(raw);
	if (!meta.ok) throw errors.badRequest(meta.error, 'invalid_form');
	const questions = readQuestions(raw.questions);
	const id = ulid(now);
	const slug = randomToken(9);
	await db.run(
		`INSERT INTO feedback_forms (id, slug, build_id, owner_id, title, intro, questions, created_at, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		id,
		slug,
		buildId,
		user.id,
		meta.value.title,
		meta.value.intro,
		JSON.stringify(questions),
		now,
		now
	);
	return { id, slug, url: `/f/${slug}` };
}

export async function listMyForms(env: Env, me: SessionUser | null) {
	if (!me) throw errors.unauthorized();
	const rows = await new Db(env.DB).all<FormRow>(
		`${FORM_SELECT} WHERE f.owner_id = ? ORDER BY f.created_at DESC LIMIT ?`,
		me.id,
		FORM_LIMITS.perOwner
	);
	return { items: rows.map(formView) };
}

async function allAnswers(db: Db, formId: string) {
	const rows = await db.all<{ answers: string }>(
		'SELECT answers FROM feedback_responses WHERE form_id = ? ORDER BY id LIMIT ?',
		formId,
		FORM_LIMITS.responses
	);
	return rows.map((r) => JSON.parse(r.answers) as Answers);
}

type ReportRow = {
	body: string;
	response_count: number;
	share_token: string | null;
	created_at: number;
};

function reportView(r: ReportRow) {
	const body = JSON.parse(r.body) as { report: ReportBody; tallies: Tally[] };
	return {
		body: body.report,
		tallies: body.tallies,
		responseCount: r.response_count,
		createdAt: r.created_at,
		shareUrl: r.share_token ? `/r/${r.share_token}` : null
	};
}

/** The author's view: the form, tallies (first page only), answers without names, the report. */
export async function getMyForm(
	env: Env,
	me: SessionUser | null,
	id: string,
	cursor: string | null
) {
	if (!me) throw errors.unauthorized();
	const db = new Db(env.DB);
	const f = await ownForm(db, me, id);
	const after = cursor && ID.test(cursor) ? cursor : null;
	const [rows, all, report] = await Promise.all([
		db.all<{ id: string; answers: string; created_at: number }>(
			`SELECT id, answers, created_at FROM feedback_responses
			  WHERE form_id = ? ${after ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
			...(after ? [f.id, after] : [f.id]),
			PAGE + 1
		),
		after ? Promise.resolve(null) : allAnswers(db, f.id),
		db.first<ReportRow>('SELECT * FROM feedback_reports WHERE form_id = ?', f.id)
	]);
	const questions = JSON.parse(f.questions) as Question[];
	return {
		form: formView(f),
		tallies: all ? tally(questions, all) : null,
		responses: rows.slice(0, PAGE).map((r) => ({
			id: r.id,
			createdAt: r.created_at,
			answers: JSON.parse(r.answers) as Answers
		})),
		next: rows.length > PAGE ? rows[PAGE - 1]!.id : null,
		report: report ? reportView(report) : null
	};
}

export async function patchForm(
	env: Env,
	me: SessionUser | null,
	id: string,
	raw: Record<string, unknown>,
	now = Date.now()
) {
	const user = requireWriter(me, now);
	const db = new Db(env.DB);
	const f = await ownForm(db, user, id);
	let title = f.title;
	let intro = f.intro;
	let questions = f.questions;
	let status = f.status;
	if ('title' in raw || 'intro' in raw) {
		const meta = parseFormMeta({ title: raw.title ?? f.title, intro: raw.intro ?? f.intro });
		if (!meta.ok) throw errors.badRequest(meta.error, 'invalid_form');
		({ title, intro } = meta.value);
	}
	if ('questions' in raw) {
		if (f.response_count > 0)
			throw new ApiError(
				409,
				'questions_locked',
				'Questions can’t change once someone has answered. Make a new form instead.'
			);
		questions = JSON.stringify(readQuestions(raw.questions));
	}
	if ('status' in raw) {
		if (raw.status !== 'open' && raw.status !== 'closed') throw errors.badRequest();
		status = raw.status;
	}
	await db.run(
		'UPDATE feedback_forms SET title = ?, intro = ?, questions = ?, status = ?, updated_at = ? WHERE id = ?',
		title,
		intro,
		questions,
		status,
		now,
		f.id
	);
	return { ok: true };
}

export async function deleteForm(env: Env, me: SessionUser | null, id: string) {
	const user = requireWriter(me);
	const db = new Db(env.DB);
	const f = await ownForm(db, user, id);
	await db.run('DELETE FROM feedback_forms WHERE id = ?', f.id);
	return { ok: true };
}

export async function deleteResponse(env: Env, me: SessionUser | null, id: string, rid: string) {
	const user = requireWriter(me);
	const db = new Db(env.DB);
	const f = await ownForm(db, user, id);
	if (!ID.test(rid)) throw errors.notFound();
	const gone = await env.DB.batch([
		env.DB.prepare('DELETE FROM feedback_responses WHERE id = ? AND form_id = ?').bind(rid, f.id),
		env.DB.prepare(
			'UPDATE feedback_forms SET response_count = max(response_count - changes(), 0) WHERE id = ?'
		).bind(f.id)
	]);
	if (!gone[0]!.meta.changes) throw errors.notFound();
	return { ok: true };
}

/** What a visitor needs for the human check on a form, or null when signed in. */
export function formHumanCheck(env: Env, me: SessionUser | null): TurnstileConfig | null {
	if (me && canWrite(me)) return null;
	if (env.TURNSTILE_SITE_KEY)
		return {
			siteKey: env.TURNSTILE_SITE_KEY,
			script: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
		};
	if (env.APP_ENV === 'development') return { siteKey: 'dev', script: '/dev/turnstile-stub' };
	return null;
}

/** The public form page. The response count stays private to the author. */
export async function getPublicForm(env: Env, me: SessionUser | null, slug: string) {
	const db = new Db(env.DB);
	const f = await publicForm(db, slug);
	const member = me && canWrite(me) ? me : null;
	const answered = member
		? !!(await db.first(
				'SELECT 1 FROM feedback_responses WHERE form_id = ? AND user_id = ?',
				f.id,
				member.id
			))
		: false;
	return {
		slug: f.slug,
		title: f.title,
		intro: f.intro,
		questions: JSON.parse(f.questions) as Question[],
		status: f.status,
		full: f.response_count >= FORM_LIMITS.responses,
		build: buildOf(f),
		own: member?.id === f.owner_id,
		answered,
		humanCheck: !member
	};
}

export async function respond(
	env: Env,
	request: Request,
	me: SessionUser | null,
	slug: string,
	raw: Record<string, unknown>,
	now = Date.now()
) {
	const db = new Db(env.DB);
	const member = me && canWrite(me, now) ? me : null;
	if (member) await enforceWriteLimit(env, member, now);
	else await enforceRateLimit(env.RL_WRITE, `form-ip:${clientIp(request)}`);
	const f = await publicForm(db, slug);
	if (member?.id === f.owner_id) throw errors.forbidden('You can’t answer your own form.');
	if (f.status !== 'open') throw new ApiError(409, 'closed', 'This form is closed.');
	if (f.response_count >= FORM_LIMITS.responses)
		throw new ApiError(409, 'full', 'This form has all the answers it can take.');
	if (member) {
		const dup = await db.first(
			'SELECT 1 FROM feedback_responses WHERE form_id = ? AND user_id = ?',
			f.id,
			member.id
		);
		if (dup) throw new ApiError(409, 'answered', 'You’ve already answered this form.');
	} else {
		const token =
			typeof raw.turnstileToken === 'string' && raw.turnstileToken.length <= 2048
				? raw.turnstileToken
				: null;
		if (!(await verifyTurnstile(env, token, clientIp(request))))
			throw new ApiError(
				403,
				'human_check',
				'The human check didn’t pass. Reload the page and try again.'
			);
	}
	const answers = parseAnswers(JSON.parse(f.questions) as Question[], raw.answers);
	if (!answers.ok)
		throw new ApiError(
			400,
			'invalid_answer',
			answers.error,
			{},
			'question' in answers ? answers.question : undefined
		);
	const id = ulid(now);
	const res = await env.DB.batch([
		env.DB.prepare(
			`INSERT INTO feedback_responses (id, form_id, user_id, answers, created_at)
			 SELECT ?, ?, ?, ?, ? WHERE EXISTS
			   (SELECT 1 FROM feedback_forms WHERE id = ? AND status = 'open' AND response_count < ?)
			 ON CONFLICT DO NOTHING`
		).bind(
			id,
			f.id,
			member?.id ?? null,
			JSON.stringify(answers.value),
			now,
			f.id,
			FORM_LIMITS.responses
		),
		env.DB.prepare(
			'UPDATE feedback_forms SET response_count = response_count + changes() WHERE id = ?'
		).bind(f.id)
	]);
	if (!res[0]!.meta.changes)
		throw new ApiError(409, 'closed', 'This form isn’t taking answers right now.');
	return { ok: true };
}

/** Writes (or rewrites, with new answers) the AI report in the fixed template. */
export async function makeReport(env: Env, me: SessionUser | null, id: string, now = Date.now()) {
	const user = requireWriter(me, now);
	await enforceWriteLimit(env, user, now);
	const db = new Db(env.DB);
	const f = await ownForm(db, user, id);
	if (f.response_count < FORM_LIMITS.reportMin)
		throw new ApiError(409, 'too_few', `A report needs at least ${FORM_LIMITS.reportMin} answers.`);
	const existing = await db.first<ReportRow>(
		'SELECT * FROM feedback_reports WHERE form_id = ?',
		f.id
	);
	if (existing && existing.response_count === f.response_count)
		throw new ApiError(409, 'no_new', 'No new answers since the last report.');
	const questions = JSON.parse(f.questions) as Question[];
	const answers = await allAnswers(db, f.id);
	const tallies = tally(questions, answers);
	const user_turn = reportPrompt(questions, tallies, answers);
	if (!(await reserveReport(env, user_turn.length, now)))
		throw new ApiError(503, 'ai_busy', 'Reports are busy today. Try again tomorrow.');
	const body = await reportProvider(env).report({ system: REPORT_SYSTEM, user: user_turn });
	if (!body)
		throw new ApiError(502, 'report_failed', 'Couldn’t write a report this time. Try again later.');
	const row: ReportRow = {
		body: JSON.stringify({ report: body, tallies }),
		response_count: answers.length,
		share_token: existing?.share_token ?? null,
		created_at: now
	};
	await db.run(
		`INSERT INTO feedback_reports (form_id, body, response_count, model, share_token, created_at)
		 VALUES (?, ?, ?, ?, ?, ?)
		 ON CONFLICT(form_id) DO UPDATE SET body = excluded.body, response_count = excluded.response_count,
		   model = excluded.model, created_at = excluded.created_at`,
		f.id,
		row.body,
		row.response_count,
		env.APP_ENV === 'production' ? 'workers-ai' : 'stand-in',
		row.share_token,
		now
	);
	return reportView(row);
}

export async function shareReport(env: Env, me: SessionUser | null, id: string, shared: boolean) {
	const user = requireWriter(me);
	const db = new Db(env.DB);
	const f = await ownForm(db, user, id);
	const existing = await db.first<ReportRow>(
		'SELECT * FROM feedback_reports WHERE form_id = ?',
		f.id
	);
	if (!existing) throw errors.notFound();
	// Turning it off and on again makes a new link, so an old one never comes back to life.
	const token = shared ? (existing.share_token ?? randomToken(18)) : null;
	await db.run('UPDATE feedback_reports SET share_token = ? WHERE form_id = ?', token, f.id);
	return { shareUrl: token ? `/r/${token}` : null };
}

/** The view-only shared report: no answers, no names, just the template and the counts. */
export async function sharedReport(env: Env, token: string) {
	if (!TOKEN.test(token)) throw errors.notFound();
	const db = new Db(env.DB);
	const r = await db.first<ReportRow & { form_id: string }>(
		'SELECT * FROM feedback_reports WHERE share_token = ?',
		token
	);
	if (!r) throw errors.notFound();
	const f = await db.first<FormRow>(`${FORM_SELECT} WHERE f.id = ?`, r.form_id);
	if (!f) throw errors.notFound();
	const view = reportView(r);
	return {
		title: f.title,
		build: buildOf(f),
		responseCount: view.responseCount,
		createdAt: view.createdAt,
		body: view.body,
		tallies: view.tallies
	};
}
