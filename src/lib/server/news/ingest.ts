// /api/ingest: the news job in GitHub Actions posts signed batches here (blueprint › News page,
// ingest pipeline). The Worker dedupes by canonical-URL hash, writes AI briefs for new Tier B
// items with Workers AI, and stores Tier A full text only. A Tier B source never stores body
// text, whatever the batch contains.
import { Db } from '../db.ts';
import { ApiError } from '../errors.ts';
import { sha256Hex } from '../keys.ts';
import { ulid } from '../../shared/ulid.ts';
import { slugify } from '../../shared/slug.ts';
import {
	BODY_MAX,
	BRIEFS_PER_BATCH,
	EXCERPT_MAX,
	INGEST_BATCH_MAX,
	NEWS_KEEP_MS,
	TITLE_MAX,
	canonicalUrl,
	clipChars,
	tagTopics
} from '../../shared/news.ts';
import { briefProvider } from './brief.ts';

export type IngestItem = {
	url: string;
	title: string;
	summary: string;
	content?: string;
	publishedAt: number | null;
	categories?: string[];
};

export type IngestBatch = {
	sourceId: string;
	status: 'ok' | 'failed';
	error?: string;
	items: IngestItem[];
};

type Source = { id: string; name: string; tier: 'A' | 'B'; topic: string; enabled: number };

const bad = (message: string) => new ApiError(400, 'bad_batch', message);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

export function parseBatch(raw: unknown): IngestBatch {
	if (!raw || typeof raw !== 'object') throw bad('Expected a JSON object.');
	const b = raw as Record<string, unknown>;
	if (typeof b.sourceId !== 'string' || !b.sourceId) throw bad('sourceId is required.');
	if (b.status !== 'ok' && b.status !== 'failed') throw bad('status must be ok or failed.');
	const items = Array.isArray(b.items) ? b.items : [];
	if (items.length > INGEST_BATCH_MAX) throw bad(`At most ${INGEST_BATCH_MAX} items per batch.`);
	return {
		sourceId: b.sourceId,
		status: b.status,
		error: str(b.error, 200) || undefined,
		items: items.map((i) => {
			const r = (i ?? {}) as Record<string, unknown>;
			return {
				url: str(r.url, 1000),
				title: str(r.title, 1000),
				summary: str(r.summary, 5000),
				content: str(r.content, BODY_MAX * 2),
				publishedAt:
					typeof r.publishedAt === 'number' && Number.isFinite(r.publishedAt)
						? r.publishedAt
						: null,
				categories: Array.isArray(r.categories)
					? r.categories.filter((c): c is string => typeof c === 'string').slice(0, 10)
					: []
			};
		})
	};
}

export async function enabledSources(env: Env) {
	return new Db(env.DB).all<{ id: string; url: string; tier: string; topic: string }>(
		'SELECT id, url, tier, topic FROM news_sources WHERE enabled = 1 ORDER BY id LIMIT 50'
	);
}

export async function ingest(env: Env, batch: IngestBatch, now = Date.now()) {
	const db = new Db(env.DB);
	const source = await db.first<Source>(
		'SELECT id, name, tier, topic, enabled FROM news_sources WHERE id = ?',
		batch.sourceId
	);
	if (!source) throw new ApiError(404, 'unknown_source', 'That source is not on the allowlist.');
	const status =
		batch.status === 'ok' ? 'ok' : `failed: ${batch.error ?? 'fetch error'}`.slice(0, 200);
	if (batch.status === 'failed' || !source.enabled) {
		// Items keep their last version while a source is failing.
		await db.run(
			'UPDATE news_sources SET last_fetch_at = ?, last_fetch_status = ? WHERE id = ?',
			now,
			source.enabled ? status : 'disabled',
			source.id
		);
		return { inserted: 0, skipped: batch.items.length, briefed: 0 };
	}

	const oldest = now - NEWS_KEEP_MS;
	const candidates: (IngestItem & { canonical: string; hash: string })[] = [];
	for (const item of batch.items) {
		const canonical = canonicalUrl(item.url);
		const title = clipChars(item.title.replace(/\s+/g, ' '), TITLE_MAX);
		if (!canonical || !title) continue;
		const published = Math.min(item.publishedAt ?? now, now);
		if (published < oldest) continue;
		const hash = await sha256Hex(canonical);
		if (candidates.some((c) => c.hash === hash)) continue;
		candidates.push({ ...item, title, publishedAt: published, canonical, hash });
	}

	const existing = new Set(
		candidates.length
			? (
					await db.all<{ url_hash: string }>(
						`SELECT url_hash FROM news_items WHERE url_hash IN (${candidates.map(() => '?').join(',')})`,
						...candidates.map((c) => c.hash)
					)
				).map((r) => r.url_hash)
			: []
	);
	// Tier B items wait for a brief: at most BRIEFS_PER_BATCH per call are stored, and the rest
	// stay in the feed for the next run (every 30 minutes) instead of being stored without one.
	const unseen = candidates.filter((c) => !existing.has(c.hash));
	const fresh = source.tier === 'B' ? unseen.slice(0, BRIEFS_PER_BATCH) : unseen;
	const deferred = unseen.length - fresh.length;

	const provider = briefProvider(env);
	let briefed = 0;
	const statements: D1PreparedStatement[] = [];
	for (const item of fresh) {
		const excerptSource = item.summary || (source.tier === 'A' ? (item.content ?? '') : '');
		const excerpt = excerptSource ? clipChars(excerptSource, EXCERPT_MAX) : null;
		let brief: string | null = null;
		let aiTopics: string[] = [];
		if (source.tier === 'B') {
			const out = await provider.brief({
				title: item.title,
				excerpt: excerpt ?? '',
				source: source.name
			});
			briefed++;
			brief = out.brief;
			aiTopics = out.topics;
		}
		// Tier B never stores body text (blueprint › News page: copyright).
		const body = source.tier === 'A' && item.content ? clipChars(item.content, BODY_MAX) : null;
		const topics = tagTopics(
			source.topic,
			`${item.title} ${excerpt ?? ''} ${(item.categories ?? []).join(' ')}`,
			aiTopics
		);
		statements.push(
			env.DB.prepare(
				`INSERT OR IGNORE INTO news_items (id, source_id, url, url_hash, title, excerpt, ai_brief, body, topics,
				                                   published_at, slug, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
			).bind(
				ulid(item.publishedAt!),
				source.id,
				item.canonical,
				item.hash,
				item.title,
				excerpt,
				brief,
				body,
				JSON.stringify(topics),
				item.publishedAt,
				slugify(item.title),
				now
			)
		);
	}
	// Spare brief capacity goes to older Tier B items that were stored without one.
	const spare = source.tier === 'B' ? BRIEFS_PER_BATCH - fresh.length : 0;
	if (spare > 0) {
		const backlog = await db.all<{ id: string; title: string; excerpt: string | null }>(
			`SELECT id, title, excerpt FROM news_items INDEXED BY news_items_unbriefed
			  WHERE source_id = ? AND ai_brief IS NULL ORDER BY published_at DESC LIMIT ?`,
			source.id,
			spare
		);
		for (const old of backlog) {
			const out = await provider.brief({
				title: old.title,
				excerpt: old.excerpt ?? '',
				source: source.name
			});
			briefed++;
			if (out.brief)
				statements.push(
					env.DB.prepare(
						'UPDATE news_items SET ai_brief = ? WHERE id = ? AND ai_brief IS NULL'
					).bind(out.brief, old.id)
				);
		}
	}
	statements.push(
		env.DB.prepare(
			`UPDATE news_sources SET last_fetch_at = ?, last_fetch_status = 'ok',
			        last_item_at = coalesce(?, last_item_at) WHERE id = ?`
		).bind(now, fresh.length ? Math.max(...fresh.map((f) => f.publishedAt!)) : null, source.id)
	);
	await env.DB.batch(statements);
	return {
		inserted: fresh.length,
		skipped: batch.items.length - fresh.length - deferred,
		deferred,
		briefed
	};
}

/** Deletes news older than 30 days that nobody discussed, 200 rows per call. */
export async function pruneNews(env: Env, now = Date.now()) {
	const res = await new Db(env.DB).run(
		`DELETE FROM news_items WHERE seq IN (
		   SELECT seq FROM news_items INDEXED BY news_items_published
		    WHERE published_at < ? AND discussion_count = 0 LIMIT 200)`,
		now - NEWS_KEEP_MS
	);
	return { deleted: res.meta.changes ?? 0 };
}
