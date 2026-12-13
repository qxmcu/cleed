// Read-only account analytics. Missing, invalid or delayed responses appear unavailable in admin.
type Usage = { configured: boolean; requests?: number; rowsRead?: number; rowsWritten?: number };
type Analytics = {
	viewer?: {
		accounts?: {
			workersInvocationsAdaptive?: { sum: { requests?: number } }[];
			d1AnalyticsAdaptiveGroups?: { sum: { rowsRead?: number; rowsWritten?: number } }[];
		}[];
	};
};

export async function cloudUsage(env: Env, date: string, now: number): Promise<Usage> {
	if (
		!import.meta.env.PROD ||
		env.APP_ENV !== 'production' ||
		!env.CF_ANALYTICS_TOKEN ||
		!env.CF_ACCOUNT_ID ||
		!env.CF_D1_DATABASE_ID
	)
		return { configured: false };
	const variables = {
		account: env.CF_ACCOUNT_ID,
		database: env.CF_D1_DATABASE_ID,
		date,
		start: date + 'T00:00:00Z',
		end: new Date(now).toISOString()
	};
	try {
		const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
			method: 'POST',
			redirect: 'error',
			signal: AbortSignal.timeout(3000),
			headers: {
				'content-type': 'application/json',
				authorization: 'Bearer ' + env.CF_ANALYTICS_TOKEN
			},
			body: JSON.stringify({
				query: `query Usage($account: string, $database: string, $date: Date, $start: Time, $end: Time) {
					viewer { accounts(filter: {accountTag: $account}) {
						workersInvocationsAdaptive(limit: 1, filter: {
							scriptName: "cleed", datetime_geq: $start, datetime_leq: $end
						}) { sum { requests } }
						d1AnalyticsAdaptiveGroups(limit: 1, filter: {
							databaseId: $database, date_geq: $date, date_leq: $date
						}) { sum { rowsRead rowsWritten } }
					} }
				}`,
				variables
			})
		});
		if (!response.ok) return { configured: true };
		const { data } = await response.json<{ data?: Analytics }>();
		const account = data?.viewer?.accounts?.[0];
		if (!account) return { configured: true };
		return {
			configured: true,
			requests: account.workersInvocationsAdaptive?.[0]?.sum.requests,
			rowsRead: account.d1AnalyticsAdaptiveGroups?.[0]?.sum.rowsRead,
			rowsWritten: account.d1AnalyticsAdaptiveGroups?.[0]?.sum.rowsWritten
		};
	} catch {
		return { configured: true };
	}
}

export function dailyCount(env: Env, name: string, delta = 1, now = Date.now()) {
	const key = name + ':' + new Date(now).toISOString().slice(0, 10);
	return env.DB.prepare(
		'INSERT INTO counters (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = value + excluded.value'
	).bind(key, delta);
}

export async function recordBanFlag(env: Env, user: string, decision: string | null) {
	try {
		const key = 'banned:' + user;
		if (decision) await env.BANS.put(key, decision);
		else await env.BANS.delete(key);
		await dailyCount(env, 'kv_writes').run();
	} catch {
		// D1 remains authoritative when the secondary KV write fails.
	}
}
