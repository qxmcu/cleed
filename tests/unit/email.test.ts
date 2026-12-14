import { afterEach, describe, expect, it, vi } from 'vitest';
import { decrypt } from '#lib/server/crypto.ts';
import { EmailAddressError, isEmailAddress, oneLineSubject, sendEmail } from '#lib/server/email.ts';

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));

function fakeDb() {
	const rows: unknown[][] = [];
	const DB = {
		prepare: (sql: string) => ({
			bind: (...args: unknown[]) => ({
				run: async () => {
					rows.push([sql, ...args]);
					return { success: true, meta: {} };
				}
			})
		})
	} as unknown as D1Database;
	return { DB, rows };
}

afterEach(() => vi.restoreAllMocks());

describe('sendEmail (dev outbox)', () => {
	it('writes the email to email_outbox with the recipient encrypted, and calls no outside service', async () => {
		const { DB, rows } = fakeDb();
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const { id } = await sendEmail(
			{ DB, DATA_KEY: KEY, EMAIL_MODE: 'dev_outbox', APP_ENV: 'production' },
			{
				to: 'asha@example.com',
				template: 'new_device_sign_in',
				subject: 'New sign-in',
				body: 'Was this you?',
				userId: 'u1'
			}
		);
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(rows).toHaveLength(1);
		const [sql, rowId, userId, toEnc, template] = rows[0]!;
		expect(sql).toContain('INSERT INTO email_outbox');
		expect(rows[0]).toContain('dev_outbox');
		expect(rows[0]).toContain('logged');
		expect(rowId).toBe(id);
		expect(userId).toBe('u1');
		expect(toEnc).not.toContain('asha');
		expect(await decrypt(toEnc as string, KEY)).toBe('asha@example.com');
		expect(template).toBe('new_device_sign_in');
	});

	it('logs only the recipient domain in production', async () => {
		const { DB } = fakeDb();
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		await sendEmail(
			{ DB, DATA_KEY: KEY, EMAIL_MODE: 'dev_outbox', APP_ENV: 'production' },
			{ to: 'asha@example.com', template: 'provider_linked', subject: 's', body: 'b' }
		);
		const logged = log.mock.calls.flat().join(' ');
		expect(logged).toContain('example.com');
		expect(logged).not.toContain('asha@');
	});
});

describe('sendEmail (Resend)', () => {
	const env = (DB: D1Database, key: string | undefined = 're_test_key') => ({
		DB,
		DATA_KEY: KEY,
		EMAIL_MODE: 'resend',
		APP_ENV: 'production',
		RESEND_API_KEY: key
	});
	const mail = {
		to: 'asha@example.com',
		template: 'new_device_sign_in' as const,
		subject: 'New sign-in',
		body: 'Open https://cleed.fyi/x?token=secret',
		userId: 'u1'
	};

	it('sends from noreply@cleed.fyi through Resend and keeps no body', async () => {
		const { DB, rows } = fakeDb();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(Response.json({ id: 'b1946ac9-6ff3-4b2c-a1f0-111111111111' }));
		const res = await sendEmail(env(DB), mail);
		expect(res.provider).toBe('resend');
		expect(res.providerId).toBe('b1946ac9-6ff3-4b2c-a1f0-111111111111');
		const [url, init] = fetchSpy.mock.calls[0]!;
		expect(String(url)).toBe('https://api.resend.com/emails');
		const headers = init!.headers as Record<string, string>;
		expect(headers.authorization).toBe('Bearer re_test_key');
		expect(headers['idempotency-key']).toBe(res.id);
		const sent = JSON.parse(String(init!.body));
		expect(sent.from).toBe('cleed. <noreply@cleed.fyi>');
		expect(sent.to).toEqual(['asha@example.com']);
		expect(sent.text).toContain('token=secret');
		const [sql, ...args] = rows[0]!;
		expect(sql).toContain("'resend', 'sent'");
		expect(args).not.toContain(mail.body);
	});

	it('queues the email for a retry when Resend refuses it', async () => {
		const { DB, rows } = fakeDb();
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
		const res = await sendEmail(env(DB), mail);
		expect(res.provider).toBe('dev_outbox');
		// Kept with status 'queued' so retryEmails tries Resend again (7·L7).
		expect(rows[0]).toContain('queued');
		expect(log.mock.calls.flat().join(' ')).toContain('resend_failed');
	});

	it('falls back to the dev outbox when Resend times out or the network fails', async () => {
		const { DB } = fakeDb();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
		expect((await sendEmail(env(DB), mail)).provider).toBe('dev_outbox');
	});

	it('falls back to the dev outbox and calls nothing when the key is missing', async () => {
		const { DB } = fakeDb();
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		expect((await sendEmail(env(DB, ''), mail)).provider).toBe('dev_outbox');
		expect(fetchSpy).not.toHaveBeenCalled();
		expect(log.mock.calls.flat().join(' ')).toContain('resend_key_missing');
	});

	it('refuses header injection in the recipient and flattens the subject to one line', async () => {
		const { DB } = fakeDb();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValue(Response.json({ id: 'abcdefgh-1' }));
		for (const to of ['a@b.co\r\nBcc: x@y.co', 'a@b.co, x@y.co', 'Name <a@b.co>', 'not-an-email']) {
			await expect(sendEmail(env(DB), { ...mail, to })).rejects.toThrow(EmailAddressError);
		}
		await sendEmail(env(DB), { ...mail, subject: 'Hi\r\nBcc: x@y.co' });
		const sent = JSON.parse(String(fetchSpy.mock.calls[0]![1]!.body));
		expect(sent.subject).toBe('Hi Bcc: x@y.co');
		expect(oneLineSubject('a\u0000b')).toBe('a b');
	});
});

describe('isEmailAddress (one shared validator, bug hunt 4·M4 and 7·H6)', () => {
	it.each([
		"mary.o'brien@gmail.com",
		'a+b@sub.example.co.in',
		'x@xn--80ak6aa92e.xn--p1ai',
		'a@b.io'
	])('accepts %s', (a) => expect(isEmailAddress(a)).toBe(true));
	it.each([
		'mom@gmail.com,',
		'mom@gmail.com.',
		'a b@x.com',
		'a@x',
		'"a"@x.com',
		'a@-x.com',
		'a@x.com\nBcc: y@z.com'
	])('refuses %s', (a) => expect(isEmailAddress(a)).toBe(false));
});
