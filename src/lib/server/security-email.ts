// Account and security emails (build-spec › Notifications: new device, provider linked/unlinked).
// Sent to the member's most recently linked verified address; nothing is sent if there is none.
import { decrypt } from './crypto.ts';
import { resendStatus, sendEmail } from './email.ts';
import { PROVIDER_NAMES, type Provider } from './auth/providers.ts';

export async function primaryEmail(env: Env, userId: string): Promise<string | null> {
	const row = await env.DB.prepare(
		`SELECT email_enc FROM identities
		  WHERE user_id = ? AND email_verified = 1 AND email_enc IS NOT NULL
		  ORDER BY linked_at DESC LIMIT 1`
	)
		.bind(userId)
		.first<{ email_enc: string }>();
	return row ? decrypt(row.email_enc, env.DATA_KEY) : null;
}

const settingsUrl = (env: Env) => `${env.PUBLIC_ORIGIN}/settings/sign-in`;
const sessionsUrl = (env: Env) => `${env.PUBLIC_ORIGIN}/settings/sessions`;

export async function sendNewDeviceEmail(
	env: Env,
	userId: string,
	info: { device: string; city: string | null; at: number }
) {
	const to = await primaryEmail(env, userId);
	if (!to) return;
	const when = new Date(info.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
	await sendEmail(env, {
		to,
		userId,
		template: 'new_device_sign_in',
		subject: 'New sign-in to your Cleed account',
		body: [
			`Your Cleed account was signed in on a new device.`,
			``,
			`Device: ${info.device}`,
			info.city ? `Approximate place: ${info.city}` : null,
			`Time: ${when} IST (UTC+5:30)`,
			``,
			`If this was you, there's nothing to do.`,
			`If it wasn't, sign out everywhere else at ${sessionsUrl(env)}, then check your sign-in methods: ${settingsUrl(env)}`
		]
			.filter((l) => l !== null)
			.join('\n')
	});
}

export async function sendProviderEmail(
	env: Env,
	userId: string,
	provider: Provider,
	change: 'linked' | 'unlinked'
) {
	const to = await primaryEmail(env, userId);
	if (!to) return;
	const name = PROVIDER_NAMES[provider];
	await sendEmail(env, {
		to,
		userId,
		template: change === 'linked' ? 'provider_linked' : 'provider_unlinked',
		subject:
			change === 'linked'
				? `${name} was linked to your Cleed account`
				: `${name} was unlinked from your Cleed account`,
		body: [
			change === 'linked'
				? `${name} can now be used to sign in to your Cleed account.`
				: `${name} can no longer be used to sign in to your Cleed account.`,
			``,
			`If you didn't do this, sign out everywhere else at ${sessionsUrl(env)}, then review your sign-in methods: ${settingsUrl(env)}`
		].join('\n')
	});
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A test security email to every admin with a verified address, then Resend's delivery status
 * for each (polled for up to ~9 s). Returns no addresses.
 */
export async function sendSecurityTestEmail(env: Env) {
	const { results: admins } = await env.DB.prepare(
		"SELECT id FROM users WHERE role = 'admin' AND status = 'active' LIMIT 3"
	).all<{ id: string }>();
	const sent: { provider: string; providerId?: string; status: string | null }[] = [];
	for (const a of admins) {
		const to = await primaryEmail(env, a.id);
		if (!to) continue;
		const res = await sendEmail(env, {
			to,
			userId: a.id,
			template: 'security_test',
			subject: 'Cleed security email test',
			body: [
				'This is a test of Cleed account and security emails.',
				'',
				'It was sent by the email-test job to check that email delivery works. There is nothing to do.',
				`Sign-in settings: ${settingsUrl(env)}`
			].join('\n')
		});
		sent.push({ provider: res.provider, providerId: res.providerId, status: null });
	}
	for (let i = 0; i < 3 && sent.some((s) => s.providerId && s.status !== 'delivered'); i++) {
		await pause(3000);
		for (const s of sent) {
			if (s.providerId && s.status !== 'delivered')
				s.status = await resendStatus(env, s.providerId);
		}
	}
	return { admins: admins.length, sent };
}
