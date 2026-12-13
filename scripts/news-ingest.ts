// News ingest (blueprint › News page, ingest pipeline). Runs in GitHub Actions every 30 minutes:
// asks the Worker for the allowlisted sources, fetches each feed, parses and normalises it, and
// POSTs signed batches to /api/ingest. The Worker dedupes by canonical-URL hash, tags topics,
// writes the Tier B AI briefs with Workers AI and stores Tier A full text only.
// Usage: JOBS_HMAC_KEY=… node scripts/news-ingest.ts [origin]
import { createHmac } from 'node:crypto';
import { parseFeed, toPlainText, type FeedEntry } from '../src/lib/shared/feed-parse.ts';
import { INGEST_BATCH_MAX } from '../src/lib/shared/news.ts';

const secret = process.env.JOBS_HMAC_KEY;
if (!secret) {
	console.error('JOBS_HMAC_KEY is not set');
	process.exit(2);
}
const origin = process.argv[2] ?? 'https://cleed.qxmcu.workers.dev';
const UA = 'cleed-news (+https://cleed.qxmcu.workers.dev/legal/terms)';
const FEED_MAX_BYTES = 3_000_000;

async function signed(path: string, payload: unknown) {
	const body = payload === undefined ? '' : JSON.stringify(payload);
	const ts = String(Date.now());
	const sig = createHmac('sha256', secret!).update(`${ts}.POST.${path}.${body}`).digest('hex');
	const res = await fetch(origin + path, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-cleed-timestamp': ts,
			'x-cleed-signature': sig
		},
		body
	});
	const text = await res.text();
	if (!res.ok) throw new Error(`${path}: ${res.status} ${text.slice(0, 300)}`);
	return JSON.parse(text) as Record<string, unknown>;
}

type Source = { id: string; url: string; tier: 'A' | 'B'; topic: string };

async function fetchText(url: string, headers: Record<string, string> = {}) {
	const res = await fetch(url, {
		headers: {
			'user-agent': UA,
			accept:
				'application/rss+xml, application/atom+xml, application/xml, application/json, text/xml;q=0.9, */*;q=0.5',
			...headers
		},
		redirect: 'follow',
		signal: AbortSignal.timeout(15_000)
	});
	if (!res.ok) throw new Error(`HTTP ${res.status}`);
	const buf = await res.arrayBuffer();
	if (buf.byteLength > FEED_MAX_BYTES) throw new Error('feed too large');
	return new TextDecoder().decode(buf);
}

/** GitHub Advisory Database (REST, reviewed advisories), CC BY 4.0. */
async function githubAdvisories(url: string): Promise<FeedEntry[]> {
	const token = process.env.GITHUB_TOKEN;
	const json = JSON.parse(
		await fetchText(url, {
			accept: 'application/vnd.github+json',
			...(token ? { authorization: `Bearer ${token}` } : {})
		})
	) as {
		html_url?: string;
		summary?: string;
		description?: string;
		published_at?: string;
		severity?: string;
		cve_id?: string | null;
		vulnerabilities?: { package?: { ecosystem?: string; name?: string } }[];
	}[];
	return json
		.filter((a) => a.html_url && a.summary)
		.map((a) => {
			const pkgs = (a.vulnerabilities ?? [])
				.map((v) => [v.package?.ecosystem, v.package?.name].filter(Boolean).join(': '))
				.filter(Boolean)
				.slice(0, 3);
			const lead = [
				a.severity && `Severity: ${a.severity}`,
				a.cve_id,
				pkgs.length && `Affects ${pkgs.join(', ')}`
			]
				.filter(Boolean)
				.join(' · ');
			const content = toPlainText((a.description ?? '').replace(/\n/g, '<br>'));
			return {
				title: a.summary!,
				url: a.html_url!,
				summary: lead || content.slice(0, 300),
				content: [lead, content].filter(Boolean).join('\n\n'),
				publishedAt: a.published_at ? Date.parse(a.published_at) : null,
				categories: ['security', 'open source']
			};
		});
}

async function entriesFor(source: Source): Promise<FeedEntry[]> {
	const u = new URL(source.url);
	if (u.hostname === 'api.github.com' && u.pathname === '/advisories')
		return githubAdvisories(source.url);
	return parseFeed(await fetchText(source.url));
}

async function run(source: Source) {
	let entries: FeedEntry[];
	try {
		entries = await entriesFor(source);
	} catch (err) {
		const error = err instanceof Error ? err.message : String(err);
		await signed('/api/ingest', { sourceId: source.id, status: 'failed', error, items: [] });
		return `${source.id}: failed (${error})`;
	}
	const newest = entries
		.sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0))
		.slice(0, INGEST_BATCH_MAX)
		.map((e) => ({
			url: e.url,
			title: e.title,
			summary: e.summary,
			// Tier B: only the feed's own excerpt leaves this job. Full text is sent for Tier A only.
			...(source.tier === 'A' ? { content: e.content } : {}),
			publishedAt: e.publishedAt,
			categories: e.categories
		}));
	const result = await signed('/api/ingest', {
		sourceId: source.id,
		status: 'ok',
		items: newest
	});
	return `${source.id}: ${entries.length} in feed, ${result.inserted} new, ${result.briefed} briefed, ${result.deferred ?? 0} for next run`;
}

const { sources } = (await signed('/api/jobs/news-sources', undefined)) as unknown as {
	sources: Source[];
};
const lines: string[] = [];
let workerErrors = 0;
for (let i = 0; i < sources.length; i += 4) {
	const results = await Promise.allSettled(sources.slice(i, i + 4).map(run));
	for (const r of results) {
		if (r.status === 'fulfilled') lines.push(r.value);
		else {
			workerErrors++;
			lines.push(`error: ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
		}
	}
}
const pruned = await signed('/api/jobs/news-prune', undefined);
lines.push(`pruned: ${pruned.deleted}`);
console.log(lines.join('\n'));
if (workerErrors) process.exit(1);
