// The only way Cleed sends email (account, security and legal messages only).
// With EMAIL_MODE "resend" and RESEND_API_KEY set, mail goes out through Resend from
// noreply@cleed.fyi. If the key is missing or Resend refuses or times out, the email is written
// to the dev outbox instead (email_outbox, recipient encrypted, plus a Worker log line), so a
// provider outage never breaks the action that triggered it.
import { decrypt, encrypt } from './crypto.ts';
import { outboundFetch } from './outbound.ts';
import { ulid } from '../shared/ulid.ts';

export type EmailTemplate =
	| 'new_device_sign_in'
	| 'provider_linked'
	| 'provider_unlinked'
	| 'parent_consent_request'
	| 'parent_consent_outcome'
	| 'export_ready'
	| 'deletion_scheduled'
	| 'deletion_done'
	| 'ban_or_suspension'
	| 'terms_changed'
	| 'rules_reminder'
	| 'work_email_code'
	| 'trusted_colleague_request'
	| 'trusted_colleague_list'
	| 'security_test';

export type EmailEnv = {
	DB: D1Database;
	DATA_KEY: string;
	EMAIL_MODE: string;
	APP_ENV: string;
	RESEND_API_KEY?: string;
	EMAIL_FROM?: string;
	STUB_ORIGIN?: string;
};

export type OutgoingEmail = {
	to: string;
	template: EmailTemplate;
	subject: string;
	body: string;
	userId?: string | null;
};

export type SentEmail = {
	id: string;
	provider: 'resend' | 'dev_outbox';
	/** Resend's id for the message, when Resend accepted it. */
	providerId?: string;
};

export const DEFAULT_FROM = 'cleed. <noreply@cleed.fyi>';
const RESEND_URL = 'https://api.resend.com/emails';

// One plain address: no display name, no list, no line breaks (blocks header injection).
// Apostrophes are allowed (o'brien@…), and so are punycode top-level domains (xn--p1ai).
const ADDRESS =
	/^[^\s@,;<>"\\]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]{1,59})$/;

/** The one email check used everywhere an address is collected or sent to. */
export function isEmailAddress(value: string): boolean {
	const addr = value.trim();
	return addr.length <= 254 && ADDRESS.test(addr);
}

export class EmailAddressError extends Error {}

/** A subject on one line: CR, LF and other control characters become spaces. */
export function oneLineSubject(subject: string): string {
	return (
		subject
			// eslint-disable-next-line no-control-regex
			.replace(/[\u0000-\u001f\u007f]+/g, ' ')
			.trim()
			.slice(0, 200)
	);
}

export function assertAddress(to: string): string {
	if (!isEmailAddress(to)) throw new EmailAddressError('invalid recipient');
	return to.trim();
}

export async function sendEmail(env: EmailEnv, email: OutgoingEmail): Promise<SentEmail> {
	const to = assertAddress(email.to);
	const subject = oneLineSubject(email.subject);
	const id = ulid();
	const domain = to.split('@')[1] ?? 'unknown';

	if (env.EMAIL_MODE === 'resend' && env.RESEND_API_KEY) {
		const providerId = await viaResend(env, id, to, subject, email.body);
		if (providerId) {
			const toEnc = await encrypt(to, env.DATA_KEY);
			// The body isn't kept once the email is sent: it can hold single-use links.
			await env.DB.prepare(
				`INSERT INTO email_outbox (id, user_id, to_email_enc, template, subject, body, provider, status, sent_at)
				 VALUES (?, ?, ?, ?, ?, '', 'resend', 'sent', ?)`
			)
				.bind(id, email.userId ?? null, toEnc, email.template, subject, Date.now())
				.run();
			console.log(
				JSON.stringify({
					level: 'info',
					event: 'email_sent',
					id,
					providerId,
					template: email.template,
					toDomain: domain
				})
			);
			return { id, provider: 'resend', providerId };
		}
	}

	const toEnc = await encrypt(to, env.DATA_KEY);
	// With Resend set up, a refused or timed-out send is queued for retryEmails (7·L7); without
	// it (development, tests) the email only goes to the dev outbox.
	const retry = env.EMAIL_MODE === 'resend' && !!env.RESEND_API_KEY;
	await env.DB.prepare(
		`INSERT INTO email_outbox (id, user_id, to_email_enc, template, subject, body, provider, status, attempts)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
	)
		.bind(
			id,
			email.userId ?? null,
			toEnc,
			email.template,
			subject,
			email.body,
			retry ? 'resend' : 'dev_outbox',
			retry ? 'queued' : 'logged',
			retry ? 1 : 0
		)
		.run();

	console.log(
		JSON.stringify({
			level: env.EMAIL_MODE === 'resend' ? 'warn' : 'info',
			event: 'email_dev_outbox',
			id,
			template: email.template,
			toDomain: domain,
			...(env.EMAIL_MODE === 'resend'
				? { reason: env.RESEND_API_KEY ? 'resend_failed' : 'resend_key_missing' }
				: {})
		})
	);
	if (env.APP_ENV === 'development') {
		console.log(
			`\n── dev outbox email ${id} ──\nTo: ${to}\nSubject: ${subject}\n\n${email.body}\n`
		);
	}
	return { id, provider: 'dev_outbox' };
}

export const EMAIL_MAX_ATTEMPTS = 3;
const EMAIL_RETRY_WINDOW_MS = 86_400_000;

/**
 * Retries emails Resend didn't accept, a few per run (scheduled job). The same id is sent as
 * Resend's idempotency key, so an email Resend did take the first time is never sent twice.
 * The body is erased once sent or given up on, since it can hold single-use links.
 */
export async function retryEmails(env: EmailEnv, budget = 3, now = Date.now()) {
	if (env.EMAIL_MODE !== 'resend' || !env.RESEND_API_KEY) return { retried: 0, sent: 0 };
	const rows = await env.DB.prepare(
		`SELECT id, to_email_enc, subject, body, attempts FROM email_outbox INDEXED BY email_outbox_queued
		  WHERE status = 'queued' AND created_at > ? ORDER BY created_at LIMIT ?`
	)
		.bind(now - EMAIL_RETRY_WINDOW_MS, budget)
		.all<{ id: string; to_email_enc: string; subject: string; body: string; attempts: number }>();
	let sent = 0;
	for (const r of rows.results) {
		const to = await decrypt(r.to_email_enc, env.DATA_KEY).catch(() => null);
		const providerId = to ? await viaResend(env, r.id, to, r.subject, r.body) : null;
		const done = !!providerId || r.attempts + 1 >= EMAIL_MAX_ATTEMPTS;
		await env.DB.prepare(
			`UPDATE email_outbox SET attempts = attempts + 1, status = ?, body = CASE WHEN ? THEN '' ELSE body END,
			 sent_at = ? WHERE id = ? AND status = 'queued'`
		)
			.bind(
				providerId ? 'sent' : done ? 'failed' : 'queued',
				done ? 1 : 0,
				providerId ? now : null,
				r.id
			)
			.run();
		if (providerId) sent++;
	}
	// Anything still queued after a day is given up on.
	await env.DB.prepare(
		`UPDATE email_outbox SET status = 'failed', body = '' WHERE status = 'queued' AND created_at <= ?`
	)
		.bind(now - EMAIL_RETRY_WINDOW_MS)
		.run();
	return { retried: rows.results.length, sent };
}

/** Resend's id for the message, or null when Resend refused it or didn't answer in time. */
async function viaResend(
	env: EmailEnv,
	id: string,
	to: string,
	subject: string,
	body: string
): Promise<string | null> {
	try {
		const res = await outboundFetch(
			env,
			RESEND_URL,
			{
				method: 'POST',
				headers: {
					authorization: `Bearer ${env.RESEND_API_KEY}`,
					'content-type': 'application/json',
					// A retry of the same email is never delivered twice.
					'idempotency-key': id
				},
				body: JSON.stringify({
					from: env.EMAIL_FROM || DEFAULT_FROM,
					to: [to],
					subject,
					text: body
				})
			},
			5000
		);
		if (!res.ok) {
			console.log(
				JSON.stringify({ level: 'warn', event: 'email_resend_refused', id, status: res.status })
			);
			return null;
		}
		const data = (await res.json()) as { id?: unknown };
		return typeof data.id === 'string' ? data.id : null;
	} catch (err) {
		console.log(
			JSON.stringify({
				level: 'warn',
				event: 'email_resend_error',
				id,
				error: err instanceof Error ? err.name : 'unknown'
			})
		);
		return null;
	}
}

/** Resend's latest delivery event for a message it accepted (e.g. "delivered"), or null. */
export async function resendStatus(env: EmailEnv, providerId: string): Promise<string | null> {
	if (!env.RESEND_API_KEY || !/^[A-Za-z0-9-]{8,64}$/.test(providerId)) return null;
	try {
		const res = await outboundFetch(
			env,
			`${RESEND_URL}/${providerId}`,
			{ headers: { authorization: `Bearer ${env.RESEND_API_KEY}` } },
			5000
		);
		if (!res.ok) return null;
		const data = (await res.json()) as { last_event?: unknown };
		return typeof data.last_event === 'string' ? data.last_event : null;
	} catch {
		return null;
	}
}
