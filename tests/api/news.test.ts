// News (Phase 6): signed ingest, dedupe, Tier B never stores full text, AI briefs checked
// against a schema, the 30-day clean-up, tabs and filters, For you following interests,
// "Less like this", the read sync (adults who opted in only) and Discuss.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signJob } from '#lib/server/jobs.ts';
import { briefProviders, parseBrief } from '#lib/server/news/brief.ts';
import { canonicalUrl, forYouScore, tagTopics } from '#lib/shared/news.ts';
import { parseFeed } from '#lib/shared/feed-parse.ts';
import { apiClient, type Call } from '../helpers/api.ts';
import { createTestEnv, settle, type TestEnv } from '../helpers/env.ts';
import { count, createUser } from '../helpers/fixtures.ts';

let env: TestEnv;
let dispose: () => Promise<void>;
let call: Call;
const prompts: string[] = [];

beforeAll(async () => {
	({ env, dispose } = await createTestEnv());
	call = apiClient(env);
	briefProviders.set(env, {
		async brief(input) {
			prompts.push(input.excerpt);
			return { brief: `Brief: ${input.title}`, topics: ['ai'] };
		}
	});
});
afterAll(() => dispose?.());

let n = 0;
async function ingest(batch: Record<string, unknown>) {
	const body = JSON.stringify(batch);
	return call('POST', '/ingest', {
		raw: body,
		headers: {
			'content-type': 'application/json',
			...(await signJob('jobs-secret', 'POST', '/api/ingest', body))
		}
	});
}
const item = (extra: Record<string, unknown> = {}) => {
	n += 1;
	return {
		url: `https://example.org/story-${n}?utm_source=feed`,
		title: `Story ${n} about model releases`,
		summary: `Short excerpt ${n}.`,
		content: `FULL ARTICLE TEXT ${n}. `.repeat(50),
		publishedAt: Date.now() - n * 60_000,
		...extra
	};
};

describe('feed parsing and rules', () => {
	it('reads RSS and Atom, decoding CDATA and entities into plain text', () => {
		const rss = `<rss><channel><item><title><![CDATA[A &amp; B]]></title><link>https://x.org/a</link>
			<description>&lt;p&gt;Hello &amp;amp; bye&lt;/p&gt;</description><pubDate>Sat, 12 Dec 2026 10:00:00 GMT</pubDate>
			<content:encoded><![CDATA[<p>Full</p><script>x()</script>]]></content:encoded></item></channel></rss>`;
		const [r] = parseFeed(rss);
		expect(r).toMatchObject({
			title: 'A & B',
			url: 'https://x.org/a',
			summary: 'Hello & bye',
			content: 'Full'
		});
		expect(r!.publishedAt).toBe(Date.parse('2026-12-12T10:00:00Z'));
		const atom = `<feed><entry><title>T</title><link rel="alternate" href="https://y.org/b"/>
			<summary>S</summary><updated>2026-12-12T10:00:00Z</updated><category term="security"/></entry></feed>`;
		expect(parseFeed(atom)[0]).toMatchObject({
			title: 'T',
			url: 'https://y.org/b',
			categories: ['security']
		});
	});

	it('canonicalises URLs for dedupe and tags 1–3 topics', () => {
		expect(canonicalUrl('http://WWW.Example.org/a/?utm_source=x&b=2#top')).toBe(
			'https://example.org/a/?b=2'
		);
		expect(canonicalUrl('https://example.org/a/')).toBe('https://example.org/a');
		expect(canonicalUrl('javascript:alert(1)')).toBeNull();
		expect(tagTopics('security', 'New LLM exploit in Android browsers')).toEqual([
			'security',
			'ai',
			'mobile'
		]);
	});

	it('accepts only schema-valid briefs of at most 60 words', () => {
		expect(parseBrief('{"brief":"Two words.","topics":["ai","nope"]}')).toEqual({
			brief: 'Two words.',
			topics: ['ai']
		});
		expect(parseBrief(JSON.stringify({ brief: 'word '.repeat(61), topics: [] })).brief).toBeNull();
		expect(parseBrief('not json').brief).toBeNull();
		expect(parseBrief('{"brief":"<script>x</script>"}').brief).toBeNull();
	});

	it('scores For you by topic match, freshness and discussion', () => {
		const now = Date.now();
		const base = { topics: ['ai'], publishedAt: now, discussionCount: 0, sourceWeight: 1 };
		expect(forYouScore(base, { web: 1 }, now)).toBe(0);
		expect(forYouScore(base, { ai: 2 }, now)).toBeGreaterThan(forYouScore(base, { ai: 1 }, now));
		expect(forYouScore({ ...base, discussionCount: 9 }, { ai: 1 }, now)).toBeGreaterThan(
			forYouScore(base, { ai: 1 }, now)
		);
		expect(forYouScore({ ...base, publishedAt: now - 86_400_000 }, { ai: 1 }, now)).toBeLessThan(
			forYouScore(base, { ai: 1 }, now)
		);
	});
});

describe('/api/ingest', () => {
	it('refuses unsigned, wrongly signed and stale batches', async () => {
		const body = JSON.stringify({ sourceId: 'openai', status: 'ok', items: [] });
		expect((await call('POST', '/ingest', { raw: body })).status).toBe(403);
		const bad = await signJob('wrong', 'POST', '/api/ingest', body);
		expect((await call('POST', '/ingest', { raw: body, headers: bad })).status).toBe(403);
		const old = await signJob('jobs-secret', 'POST', '/api/ingest', body, Date.now() - 6 * 60_000);
		expect((await call('POST', '/ingest', { raw: body, headers: old })).status).toBe(403);
	});

	it('never stores full text from a Tier B source, briefs it from the feed excerpt, and dedupes', async () => {
		const a = item();
		const res = await ingest({
			sourceId: 'openai',
			status: 'ok',
			items: [a, { ...a, url: a.url.replace('?utm_source=feed', '') }]
		});
		expect(res.status).toBe(200);
		expect(await res.data()).toMatchObject({ inserted: 1, briefed: 1 });
		const row = await env.DB.prepare(
			"SELECT body, excerpt, ai_brief, topics FROM news_items WHERE source_id = 'openai' ORDER BY seq DESC LIMIT 1"
		).first<{ body: string | null; excerpt: string; ai_brief: string; topics: string }>();
		expect(row!.body).toBeNull();
		expect(row!.excerpt).toBe(a.summary);
		expect(row!.ai_brief).toBe(`Brief: ${a.title}`);
		expect(JSON.parse(row!.topics)).toContain('ai');
		expect(prompts.at(-1)).not.toContain('FULL ARTICLE');
		// No Tier B row anywhere holds body text.
		expect(
			await count(
				env,
				'news_items n JOIN news_sources s ON s.id = n.source_id',
				"s.tier = 'B' AND n.body IS NOT NULL"
			)
		).toBe(0);
		const again = await (await ingest({ sourceId: 'openai', status: 'ok', items: [a] })).data();
		expect(again).toMatchObject({ inserted: 0, skipped: 1 });
	});

	it('stores at most 10 Tier B items per call so each one gets a brief; the rest wait', async () => {
		const items = Array.from({ length: 14 }, () => item());
		const first = await (await ingest({ sourceId: 'verge', status: 'ok', items })).data();
		expect(first).toMatchObject({ inserted: 10, deferred: 4, briefed: 10 });
		const second = await (await ingest({ sourceId: 'verge', status: 'ok', items })).data();
		expect(second).toMatchObject({ inserted: 4, deferred: 0, skipped: 10 });
		expect(await count(env, 'news_items', "source_id = 'verge' AND ai_brief IS NULL")).toBe(0);
	});

	it('stores Tier A full text, records failures, and refuses unknown sources', async () => {
		const a = item({ title: 'Advisory for VPN appliances' });
		await ingest({ sourceId: 'cisa', status: 'ok', items: [a] });
		const row = await env.DB.prepare('SELECT body, ai_brief FROM news_items WHERE url = ?')
			.bind(canonicalUrl(a.url))
			.first<{ body: string; ai_brief: string | null }>();
		expect(row!.body).toContain('FULL ARTICLE TEXT');
		expect(row!.ai_brief).toBeNull();
		await ingest({ sourceId: 'cisa', status: 'failed', error: 'HTTP 503', items: [] });
		const src = await env.DB.prepare(
			"SELECT last_fetch_status FROM news_sources WHERE id = 'cisa'"
		).first<{
			last_fetch_status: string;
		}>();
		expect(src!.last_fetch_status).toBe('failed: HTTP 503');
		expect((await ingest({ sourceId: 'nope', status: 'ok', items: [] })).status).toBe(404);
	});

	it('the clean-up deletes items older than 30 days unless they have discussions', async () => {
		const old = Date.now() - 31 * 86_400_000;
		await env.DB.batch([
			env.DB.prepare(
				`INSERT INTO news_items (id, source_id, url, url_hash, title, topics, published_at, discussion_count)
				 VALUES ('01JOLDNEWS0000000000000001', 'hn', 'https://o.org/1', 'old-1', 'Old', '[]', ?, 0),
				        ('01JOLDNEWS0000000000000002', 'hn', 'https://o.org/2', 'old-2', 'Old discussed', '[]', ?, 2)`
			).bind(old, old)
		]);
		const path = '/api/jobs/news-prune';
		const res = await call('POST', '/jobs/news-prune', {
			headers: await signJob('jobs-secret', 'POST', path, '')
		});
		expect((await res.data()).deleted).toBeGreaterThanOrEqual(1);
		expect(await count(env, 'news_items', "url_hash = 'old-1'")).toBe(0);
		expect(await count(env, 'news_items', "url_hash = 'old-2'")).toBe(1);
	});
});

describe('reading news', () => {
	it('Latest, topic filters and Most discussed page with a cursor', async () => {
		const items = Array.from({ length: 30 }, () => item({ title: 'Security patch roundup' }));
		await ingest({ sourceId: 'cisa', status: 'ok', items: items.slice(0, 15) });
		await ingest({ sourceId: 'cisa', status: 'ok', items: items.slice(15) });
		const first = await (await call('GET', '/news?tab=latest')).data();
		expect(first.items).toHaveLength(25);
		expect(first.nextCursor).toBeTruthy();
		const second = await (await call('GET', `/news?tab=latest&cursor=${first.nextCursor}`)).data();
		const ids = new Set(first.items.map((i: { id: string }) => i.id));
		expect(second.items.every((i: { id: string }) => !ids.has(i.id))).toBe(true);

		const sec = await (await call('GET', '/news?tab=latest&topic=security')).data();
		expect(sec.items.length).toBeGreaterThan(0);
		expect(sec.items.every((i: { topics: string[] }) => i.topics.includes('Security'))).toBe(true);
		expect((await call('GET', '/news?tab=for-you')).status).toBe(401);
	});

	it('For you follows interests, explains why, and Less like this hides the item', async () => {
		await ingest({
			sourceId: 'node-blog',
			status: 'ok',
			items: [item({ title: 'Browser release notes' })]
		});
		await ingest({
			sourceId: 'arxiv-ai',
			status: 'ok',
			items: [item({ title: 'A research paper on agents' })]
		});
		const u = await createUser(env);
		await env.DB.prepare("INSERT INTO interests (user_id, topic) VALUES (?, 'web')")
			.bind(u.id)
			.run();
		const web = await (await call('GET', '/news?tab=for-you', { cookie: u.cookie })).data();
		expect(web.items.length).toBeGreaterThan(0);
		expect(web.items.every((i: { topicIds: string[] }) => i.topicIds.includes('web'))).toBe(true);
		expect(web.items[0].whyInterest).toBe('Web');

		// Interests change: For you changes with them.
		const put = await call('PUT', '/me/interests', {
			cookie: u.cookie,
			body: { interests: ['research', 'design', 'hardware'] }
		});
		expect(put.status).toBe(200);
		const research = await (await call('GET', '/news?tab=for-you', { cookie: u.cookie })).data();
		expect(research.items.length).toBeGreaterThan(0);
		expect(
			research.items.every((i: { topicIds: string[] }) => i.topicIds.includes('research'))
		).toBe(true);

		const target = research.items[0].id;
		expect(
			(await call('POST', `/news/${target}/less-like-this`, { cookie: u.cookie })).status
		).toBe(200);
		const after = await (await call('GET', '/news?tab=for-you', { cookie: u.cookie })).data();
		expect(after.items.map((i: { id: string }) => i.id)).not.toContain(target);
		const w = await env.DB.prepare(
			"SELECT weight FROM interests WHERE user_id = ? AND topic = 'research'"
		)
			.bind(u.id)
			.first<{ weight: number }>();
		expect(w!.weight).toBeLessThan(1);
	});

	it('never personalises teens: no read learning and Less like this leaves weights alone', async () => {
		const teen = await createUser(env, { ageBand: '14-17', prefs: { personalise: true } });
		await env.DB.prepare("INSERT INTO interests (user_id, topic) VALUES (?, 'research')")
			.bind(teen.id)
			.run();
		const res = await call('POST', '/news/reads', {
			cookie: teen.cookie,
			body: { topics: { research: 5 } }
		});
		expect(res.status).toBe(403);
		const list = await (await call('GET', '/news?tab=for-you', { cookie: teen.cookie })).data();
		await call('POST', `/news/${list.items[0].id}/less-like-this`, { cookie: teen.cookie });
		const w = await env.DB.prepare('SELECT weight FROM interests WHERE user_id = ?')
			.bind(teen.id)
			.first<{ weight: number }>();
		expect(w!.weight).toBe(1);
	});

	it('read sync nudges weights for adults who opted in, once per session window', async () => {
		const off = await createUser(env);
		expect(
			(await call('POST', '/news/reads', { cookie: off.cookie, body: { topics: { web: 3 } } }))
				.status
		).toBe(409);
		const on = await createUser(env, { prefs: { personalise: true } });
		await env.DB.prepare("INSERT INTO interests (user_id, topic) VALUES (?, 'web')")
			.bind(on.id)
			.run();
		const first = await (
			await call('POST', '/news/reads', {
				cookie: on.cookie,
				body: { topics: { web: 3, nope: 4 } }
			})
		).data();
		expect(first.synced).toBe(true);
		const second = await (
			await call('POST', '/news/reads', { cookie: on.cookie, body: { topics: { web: 3 } } })
		).data();
		expect(second.synced).toBe(false);
		const w = await env.DB.prepare(
			"SELECT weight FROM interests WHERE user_id = ? AND topic = 'web'"
		)
			.bind(on.id)
			.first<{ weight: number }>();
		expect(w!.weight).toBeCloseTo(1.15);
	});

	it('Discuss creates a Discussion attached to the item, listed on the item page and counted', async () => {
		const a = item({ title: 'Something worth discussing' });
		await ingest({ sourceId: 'github-blog', status: 'ok', items: [a] });
		const row = await env.DB.prepare('SELECT id FROM news_items WHERE url = ?')
			.bind(canonicalUrl(a.url))
			.first<{ id: string }>();
		const u = await createUser(env);
		const res = await call('POST', '/posts', {
			cookie: u.cookie,
			body: {
				type: 'discussion',
				title: 'What do you think?',
				body: 'Thoughts on this release.',
				flair: 'discussion',
				newsItemId: row!.id,
				contentAck: true
			}
		});
		expect(res.status).toBe(201);
		await settle(env);
		const page = await (await call('GET', `/news/${row!.id}`)).data();
		expect(page.item.discussionCount).toBe(1);
		expect(page.item.body).toBeNull();
		expect(page.discussions[0].title).toBe('What do you think?');
		const discussed = await (await call('GET', '/news?tab=discussed')).data();
		expect(discussed.items[0].id).toBe(row!.id);

		const post = (await res.data()).id;
		await call('DELETE', `/posts/${post}`, { cookie: u.cookie });
		expect((await (await call('GET', `/news/${row!.id}`)).data()).item.discussionCount).toBe(0);
	});

	it('bookmarks a news item', async () => {
		const u = await createUser(env);
		const list = await (await call('GET', '/news?tab=latest')).data();
		const id = list.items[0].id;
		expect(
			(await call('POST', `/news/${id}/bookmark`, { cookie: u.cookie, body: { on: true } })).status
		).toBe(200);
		const again = await (await call('GET', '/news?tab=latest', { cookie: u.cookie })).data();
		expect(again.items.find((i: { id: string }) => i.id === id).bookmarked).toBe(true);
	});
});
