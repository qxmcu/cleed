// The only way Cleed sends email (account, security and legal messages only).
// Until the domain is bought there is no provider: every email is written to the
// email_outbox table (recipient encrypted) and logged, and nothing leaves Cleed.
import { encrypt } from './crypto.ts';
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
	| 'trusted_colleague_list';

export type EmailEnv = {
	DB: D1Database;
	DATA_KEY: string;
	EMAIL_MODE: string;
	APP_ENV: string;
};

export type OutgoingEmail = {
	to: string;
	template: EmailTemplate;
	subject: string;
	body: string;
	userId?: string | null;
};

export async function sendEmail(env: EmailEnv, email: OutgoingEmail): Promise<{ id: string }> {
	if (env.EMAIL_MODE !== 'dev_outbox') {
		// Resend (Brevo fallback) is wired in once the domain is verified.
		throw new Error(`EMAIL_MODE "${env.EMAIL_MODE}" has no provider configured yet`);
	}
	const id = ulid();
	const toEnc = await encrypt(email.to, env.DATA_KEY);
	await env.DB.prepare(
		`INSERT INTO email_outbox (id, user_id, to_email_enc, template, subject, body, provider, status)
		 VALUES (?, ?, ?, ?, ?, ?, 'dev_outbox', 'logged')`
	)
		.bind(id, email.userId ?? null, toEnc, email.template, email.subject, email.body)
		.run();

	const domain = email.to.split('@')[1] ?? 'unknown';
	console.log(
		JSON.stringify({
			level: 'info',
			event: 'email_dev_outbox',
			id,
			template: email.template,
			toDomain: domain
		})
	);
	if (env.APP_ENV === 'development') {
		console.log(
			`\n── dev outbox email ${id} ──\nTo: ${email.to}\nSubject: ${email.subject}\n\n${email.body}\n`
		);
	}
	return { id };
}
