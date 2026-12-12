import { afterEach, describe, expect, it, vi } from 'vitest';
import { decrypt } from '#lib/server/crypto.ts';
import { sendEmail } from '#lib/server/email.ts';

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
		expect(sql).toContain("'dev_outbox'");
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

	it('refuses to send when no provider is configured', async () => {
		const { DB } = fakeDb();
		await expect(
			sendEmail(
				{ DB, DATA_KEY: KEY, EMAIL_MODE: 'resend', APP_ENV: 'production' },
				{ to: 'a@b.c', template: 'export_ready', subject: 's', body: 'b' }
			)
		).rejects.toThrow(/no provider/);
	});
});
