import { describe, expect, it, vi } from 'vitest';
import { Db } from '#lib/server/db.ts';

function fakeD1(rowsRead: number) {
	return {
		prepare: () => ({
			bind: () => ({
				all: async () => ({ results: [{ a: 1 }], meta: { rows_read: rowsRead } }),
				run: async () => ({ results: [], meta: { rows_read: rowsRead } })
			})
		})
	} as unknown as D1Database;
}

describe('Db rows_read logging', () => {
	it('totals rows_read per request', async () => {
		const db = new Db(fakeD1(40));
		await db.all('SELECT 1');
		await db.first('SELECT 1');
		expect(db.rowsRead).toBe(80);
	});
	it('flags a request that reads over 1,000 rows', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const db = new Db(fakeD1(600));
		await db.all('SELECT 1');
		expect(warn).not.toHaveBeenCalled();
		await db.all('SELECT 2');
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0]![0]).toContain('rows_read_over_limit');
		warn.mockRestore();
	});
	it('logs each query in dev', async () => {
		const log = vi.spyOn(console, 'log').mockImplementation(() => {});
		await new Db(fakeD1(3), true).run('UPDATE x');
		expect(log.mock.calls[0]![0]).toContain('"rows_read":3');
		log.mockRestore();
	});
});
