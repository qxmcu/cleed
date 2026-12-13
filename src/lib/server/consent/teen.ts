// Teen sign-up and parental consent (build-spec › Teen path and consent, Key user flow 2,
// Legal checkpoint 6). A 14–17 answer at onboarding step 1 creates the account as
// `awaiting_parent` (read-only) and emails the parent a single-use link valid 7 days.
// Approve: the teen continues onboarding with teen restrictions on. Decline or expiry: the
// account and its data are deleted, and the teen is told on their next visit.
import { ApiError, errors } from '../errors.ts';
import { encrypt, decrypt } from '../crypto.ts';
import { keyedHash, randomToken } from '../keys.ts';
import { sendEmail } from '../email.ts';
import { ulid } from '../../shared/ulid.ts';
import { consentStatement } from '../consent.ts';
import { deleteUnapprovedTeen } from '../account.ts';
import { parentVerifier, type VerificationInput } from './verifier.ts';
import { istDay } from '../../shared/time.ts';

export const PARENT_LINK_TTL_MS = 7 * 86_400_000;
export const MAX_RESENDS_PER_DAY = 3;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

export const teenSignupOpen = (env: Env) => env.TEEN_SIGNUP_ENABLED === 'true';

export function parseParentEmail(raw: unknown, teenEmail: string | null): string {
	const email = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
	if (!EMAIL_RE.test(email))
		throw errors.badRequest("Add your parent or guardian's email.", 'parent_email');
	if (teenEmail && email === teenEmail.trim().toLowerCase())
		throw errors.badRequest(
			"Use your parent or guardian's email, not your own.",
			'parent_email_same'
		);
	return email;
}

function consentEmail(env: Env, handle: string, token: string) {
	const link = `${env.PUBLIC_ORIGIN}/consent/${token}`;
	return {
		subject: `@${handle} wants to join Cleed`,
		body: [
			`Your child signed up to Cleed as @${handle} and named you as their parent or guardian.`,
			'',
			'Cleed is a site where student builders share projects and get feedback. Under-18 accounts have extra protections: no Mature posts, swear masking always on, no personalised feeds, and profiles hidden from search engines.',
			'',
			`Review and approve or decline here (the link works once and expires in 7 days):`,
			link,
			'',
			'If you do nothing, the account is deleted after 7 days. If you did not expect this email, you can ignore it.'
		].join('\n')
	};
}

/** Statements that open a consent request plus the email to send once they commit. */
export async function openRequest(
	env: Env,
	teen: { id: string; handle: string },
	parentEmail: string,
	now = Date.now()
) {
	const token = randomToken(32);
	const statement = env.DB.prepare(
		`INSERT INTO parent_consent_requests (id, teen_user_id, parent_email_enc, token_hash, expires_at, resend_day, created_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?)`
	).bind(
		ulid(now),
		teen.id,
		await encrypt(parentEmail, env.DATA_KEY),
		await keyedHash(env.DATA_KEY, 'consent', token),
		now + PARENT_LINK_TTL_MS,
		istDay(now),
		now
	);
	const mail = consentEmail(env, teen.handle, token);
	const send = () =>
		sendEmail(env, {
			to: parentEmail,
			template: 'parent_consent_request',
			subject: mail.subject,
			body: mail.body,
			userId: teen.id
		});
	return { statement, send };
}

type RequestRow = {
	id: string;
	teen_user_id: string;
	parent_email_enc: string;
	expires_at: number;
	used_at: number | null;
	outcome: string | null;
	resend_count: number;
	resend_day: string | null;
};

async function openRequestFor(env: Env, teenId: string) {
	return env.DB.prepare(
		`SELECT id, teen_user_id, parent_email_enc, expires_at, used_at, outcome, resend_count, resend_day
		   FROM parent_consent_requests INDEXED BY parent_consent_teen
		  WHERE teen_user_id = ? AND outcome IS NULL ORDER BY created_at DESC LIMIT 1`
	)
		.bind(teenId)
		.first<RequestRow>();
}

/** The teen's waiting screen: where the email went (masked) and how many resends are left. */
export async function waitingView(env: Env, teenId: string, now = Date.now()) {
	const row = await openRequestFor(env, teenId);
	if (!row) return null;
	const email = await decrypt(row.parent_email_enc, env.DATA_KEY);
	const [name = '', domain = ''] = email.split('@');
	const today = istDay(now);
	const used = row.resend_day === today ? row.resend_count : 0;
	return {
		sentTo: `${name.slice(0, 1)}${'•'.repeat(Math.max(1, Math.min(6, name.length - 1)))}@${domain}`,
		expiresAt: row.expires_at,
		resendsLeft: Math.max(0, MAX_RESENDS_PER_DAY - used)
	};
}

/**
 * Resend or Change email: a new single-use token replaces the old one (the old link stops
 * working) and the 7 days start again. At most 3 a day (IST).
 */
export async function resendRequest(
	env: Env,
	teen: { id: string; handle: string },
	newEmail: string | null,
	now = Date.now()
) {
	const row = await openRequestFor(env, teen.id);
	if (!row) throw errors.notFound();
	const today = istDay(now);
	const used = row.resend_day === today ? row.resend_count : 0;
	if (used >= MAX_RESENDS_PER_DAY)
		throw new ApiError(429, 'resend_limit', 'You can resend 3 times a day. Try again tomorrow.');
	const email = newEmail ?? (await decrypt(row.parent_email_enc, env.DATA_KEY));
	const token = randomToken(32);
	await env.DB.prepare(
		`UPDATE parent_consent_requests SET token_hash = ?, parent_email_enc = ?, expires_at = ?,
		        resend_count = ?, resend_day = ? WHERE id = ? AND outcome IS NULL`
	)
		.bind(
			await keyedHash(env.DATA_KEY, 'consent', token),
			await encrypt(email, env.DATA_KEY),
			now + PARENT_LINK_TTL_MS,
			used + 1,
			today,
			row.id
		)
		.run();
	const mail = consentEmail(env, teen.handle, token);
	await sendEmail(env, {
		to: email,
		template: 'parent_consent_request',
		subject: mail.subject,
		body: mail.body,
		userId: teen.id
	});
	return waitingView(env, teen.id, now);
}

type TokenRow = RequestRow & { handle: string; status: string };

async function byToken(env: Env, token: string, now: number) {
	if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return { state: 'invalid' as const };
	const row = await env.DB.prepare(
		`SELECT r.id, r.teen_user_id, r.parent_email_enc, r.expires_at, r.used_at, r.outcome,
		        r.resend_count, r.resend_day, u.handle, u.status
		   FROM parent_consent_requests r JOIN users u ON u.id = r.teen_user_id
		  WHERE r.token_hash = ?`
	)
		.bind(await keyedHash(env.DATA_KEY, 'consent', token))
		.first<TokenRow>();
	if (!row) return { state: 'invalid' as const };
	if (row.used_at || row.outcome) return { state: 'used' as const };
	if (row.expires_at <= now) return { state: 'expired' as const };
	return { state: 'open' as const, row };
}

/** GET /consent/:token: what the parent page needs. Never reveals the parent's email. */
export async function parentView(env: Env, token: string, now = Date.now()) {
	const found = await byToken(env, token, now);
	if (found.state !== 'open') return { state: found.state };
	const verifier = parentVerifier(env);
	return {
		state: 'open' as const,
		handle: found.row.handle,
		expiresAt: found.row.expires_at,
		verification: {
			method: verifier.method,
			label: verifier.label,
			description: verifier.description
		}
	};
}

function closed(state: 'invalid' | 'used' | 'expired') {
	return state === 'expired'
		? new ApiError(410, 'consent_expired', 'This link has expired.')
		: state === 'used'
			? new ApiError(409, 'consent_used', 'This link has already been used.')
			: errors.notFound();
}

export async function approve(
	env: Env,
	request: Request,
	token: string,
	body: { guardian?: unknown; consent?: unknown; verification?: unknown },
	now = Date.now()
) {
	const found = await byToken(env, token, now);
	if (found.state !== 'open') throw closed(found.state);
	if (body.guardian !== true)
		throw errors.badRequest(
			`Confirm you are the parent or lawful guardian of @${found.row.handle}.`,
			'guardian_required'
		);
	if (body.consent !== true)
		throw errors.badRequest("Consent to Cleed processing your child's data.", 'consent_required');
	const result = await parentVerifier(env).verify(
		env,
		(body.verification ?? {}) as VerificationInput
	);
	if (!result.ok) throw errors.badRequest(result.message, 'verification_failed');
	const teenId = found.row.teen_user_id;
	const batch = await env.DB.batch([
		env.DB.prepare(
			`UPDATE parent_consent_requests SET used_at = ?, outcome = 'approved', method = ?, verified_at = ?
			  WHERE id = ? AND used_at IS NULL AND outcome IS NULL`
		).bind(now, result.method, now, found.row.id),
		// The parent's consent is the teen's record: checkpoint 6, both boxes and the method.
		await consentStatement(env, request, teenId, 'parent_consent', 'given', result.method, now),
		env.DB.prepare(
			`UPDATE users SET status = 'onboarding', updated_at = ?
			  WHERE id = ? AND status = 'awaiting_parent'
			    AND EXISTS (SELECT 1 FROM parent_consent_requests WHERE id = ? AND outcome = 'approved' AND used_at = ?)`
		).bind(now, teenId, found.row.id, now)
	]);
	if (!batch[0]?.meta.changes) throw closed('used');
	return { handle: found.row.handle };
}

export async function decline(env: Env, token: string, now = Date.now()) {
	const found = await byToken(env, token, now);
	if (found.state !== 'open') throw closed(found.state);
	const marked = await env.DB.prepare(
		`UPDATE parent_consent_requests SET used_at = ?, outcome = 'declined'
		  WHERE id = ? AND used_at IS NULL AND outcome IS NULL`
	)
		.bind(now, found.row.id)
		.run();
	if (!marked.meta.changes) throw closed('used');
	await deleteUnapprovedTeen(env, found.row.teen_user_id, 'declined', now);
	return { handle: found.row.handle };
}

/** Daily job: teen accounts whose parent link ran out are deleted. At most 25 per run. */
export async function expireRequests(env: Env, now = Date.now()) {
	const due = await env.DB.prepare(
		`SELECT r.id, r.teen_user_id FROM parent_consent_requests r INDEXED BY parent_consent_open
		  JOIN users u ON u.id = r.teen_user_id
		  WHERE r.outcome IS NULL AND r.expires_at <= ? AND u.status = 'awaiting_parent' LIMIT 25`
	)
		.bind(now)
		.all<{ id: string; teen_user_id: string }>();
	for (const r of due.results) {
		await env.DB.prepare("UPDATE parent_consent_requests SET outcome = 'expired' WHERE id = ?")
			.bind(r.id)
			.run();
		await deleteUnapprovedTeen(env, r.teen_user_id, 'expired', now);
	}
	return { expired: due.results.length };
}
