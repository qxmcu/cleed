// D1 helpers that log rows_read in dev and flag any request reading over 1,000 rows
// (CLAUDE.md › Hard limits). Use these instead of calling DB.prepare directly.
export const ROWS_READ_WARN = 1000;

export type QueryLog = { sql: string; rowsRead: number };

export class Db {
	readonly log: QueryLog[] = [];
	constructor(
		private readonly d1: D1Database,
		private readonly dev = false
	) {}

	get rowsRead(): number {
		return this.log.reduce((n, q) => n + q.rowsRead, 0);
	}

	private record(sql: string, meta: { rows_read?: number } | undefined) {
		const rowsRead = meta?.rows_read ?? 0;
		this.log.push({ sql, rowsRead });
		if (this.dev)
			console.log(JSON.stringify({ level: 'debug', rows_read: rowsRead, sql: sql.slice(0, 120) }));
		if (this.rowsRead > ROWS_READ_WARN) {
			console.warn(
				JSON.stringify({
					level: 'warn',
					event: 'rows_read_over_limit',
					total: this.rowsRead,
					sql: sql.slice(0, 120)
				})
			);
		}
	}

	async all<T>(sql: string, ...params: unknown[]): Promise<T[]> {
		const res = await this.d1
			.prepare(sql)
			.bind(...params)
			.all<T>();
		this.record(sql, res.meta);
		return res.results;
	}

	async first<T>(sql: string, ...params: unknown[]): Promise<T | null> {
		const res = await this.d1
			.prepare(sql)
			.bind(...params)
			.all<T>();
		this.record(sql, res.meta);
		return res.results[0] ?? null;
	}

	/** Several reads in one round trip; each result is logged like all(). */
	async batchAll<T>(queries: { sql: string; params: unknown[] }[]): Promise<T[][]> {
		if (!queries.length) return [];
		const res = await this.d1.batch<T>(
			queries.map((q) => this.d1.prepare(q.sql).bind(...q.params))
		);
		return res.map((r, i) => {
			this.record(queries[i]!.sql, r.meta);
			return r.results;
		});
	}

	async run(sql: string, ...params: unknown[]): Promise<D1Result> {
		const res = await this.d1
			.prepare(sql)
			.bind(...params)
			.run();
		this.record(sql, res.meta);
		return res;
	}
}
