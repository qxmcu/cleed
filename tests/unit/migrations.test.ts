// Applies every migration and the seed to an in-memory SQLite (same engine family as D1)
// and checks the schema rules that matter: tables, append-only logs, FTS, and that hot
// queries use an index instead of scanning.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';

let db: DatabaseSync;

beforeAll(() => {
	db = new DatabaseSync(':memory:');
	db.exec('PRAGMA foreign_keys = ON;');
	for (const f of readdirSync('migrations')
		.filter((f) => f.endsWith('.sql'))
		.sort()) {
		db.exec(readFileSync(`migrations/${f}`, 'utf8'));
	}
	const seed = execFileSync(process.execPath, ['--no-warnings', 'scripts/seed.ts'], {
		encoding: 'utf8'
	});
	db.exec(seed);
});

const plan = (sql: string) =>
	(db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[])
		.map((r) => r.detail)
		.join(' | ');

describe('migration 0001', () => {
	it('creates every table in the data model', () => {
		const names = new Set(
			(
				db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
					name: string;
				}[]
			).map((r) => r.name)
		);
		for (const t of [
			'users',
			'identities',
			'sessions',
			'consents',
			'parent_consent_requests',
			'handle_history',
			'posts',
			'builds',
			'post_revisions',
			'collaborators',
			'hubs',
			'comments',
			'votes',
			'feedback',
			'follows',
			'communities',
			'community_members',
			'community_mods',
			'community_rules',
			'community_bans',
			'marks',
			'ship_friday',
			'career_entries',
			'career_entry_builds',
			'media',
			'news_sources',
			'news_items',
			'interests',
			'notifications',
			'notify_outbox',
			'email_outbox',
			'push_subscriptions',
			'connections',
			'reports',
			'ai_labels',
			'moderation_actions',
			'appeals',
			'strikes',
			'ban_fingerprints',
			'grievances',
			'counters',
			'bookmarks',
			'bookmark_folders',
			'blocks',
			'mutes',
			'muted_words',
			'posts_fts',
			'builds_fts',
			'users_fts',
			'news_fts'
		]) {
			expect(names, t).toContain(t);
		}
	});

	it('only allows the four sign-in providers', () => {
		const user = db.prepare('SELECT id FROM users LIMIT 1').get() as { id: string };
		expect(() =>
			db
				.prepare(
					"INSERT INTO identities (id, user_id, provider, provider_user_id, linked_at) VALUES ('x', ?, 'microsoft', '1', 0)"
				)
				.run(user.id)
		).toThrow(/CHECK/);
	});

	it('keeps consents append-only', () => {
		expect(() => db.exec("UPDATE consents SET version = '9'")).toThrow(/append-only/);
		expect(() => db.exec('DELETE FROM consents')).toThrow(/append-only/);
	});

	it('lets moderation_actions change only appeal_status', () => {
		db.exec(
			"INSERT INTO moderation_actions (id, target, action, reason) VALUES ('ma1', 'post:x', 'remove', 'spam')"
		);
		db.exec("UPDATE moderation_actions SET appeal_status = 'pending' WHERE id = 'ma1'");
		expect(() =>
			db.exec("UPDATE moderation_actions SET reason = 'other' WHERE id = 'ma1'")
		).toThrow(/append-only/);
		expect(() => db.exec("DELETE FROM moderation_actions WHERE id = 'ma1'")).toThrow(/append-only/);
	});

	it('stores an Ask downvote reason only on downvotes', () => {
		const [a, b] = db.prepare('SELECT id FROM users LIMIT 2').all() as { id: string }[];
		expect(() =>
			db
				.prepare(
					"INSERT INTO votes (user_id, target_type, target_id, target_author_id, value, weight, reason) VALUES (?, 'post', 'p-x', ?, 1, 1, 'off_topic')"
				)
				.run(a!.id, b!.id)
		).toThrow(/CHECK/);
	});

	it('keeps the FTS index in sync with posts', () => {
		const hit = db
			.prepare(
				"SELECT p.id FROM posts_fts f JOIN posts p ON p.seq = f.rowid WHERE posts_fts MATCH 'malayalam'"
			)
			.all();
		expect(hit.length).toBeGreaterThan(0);
		db.exec("UPDATE posts SET body_masked = 'zzqx unique words' WHERE seq = 1");
		expect(
			db.prepare("SELECT rowid FROM posts_fts WHERE posts_fts MATCH 'zzqx'").all()
		).toHaveLength(1);
	});

	it('seeds realistic demo data', () => {
		const count = (t: string) =>
			(db.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n;
		expect(count('users')).toBeGreaterThanOrEqual(12);
		expect(count('builds')).toBeGreaterThanOrEqual(5);
		expect(count('feedback')).toBeGreaterThan(5);
		expect(count('career_entries')).toBeGreaterThan(5);
		expect(count('news_items')).toBeGreaterThan(0);
	});

	describe('hot queries use an index (no full scans)', () => {
		const cases: Record<string, string> = {
			latest:
				"SELECT id FROM posts WHERE status = 'live' AND created_at < 9e15 ORDER BY created_at DESC LIMIT 25",
			flair:
				"SELECT id FROM posts WHERE status = 'live' AND flair = 'devlog' AND created_at < 9e15 ORDER BY created_at DESC LIMIT 25",
			top: "SELECT id FROM posts WHERE status = 'live' ORDER BY hot_score DESC LIMIT 25",
			discussions:
				"SELECT id FROM posts WHERE type = 'discussion' AND status = 'live' AND last_activity_at > 0 ORDER BY last_activity_at DESC LIMIT 25",
			community: "SELECT id FROM posts WHERE community_id = 'c' ORDER BY created_at DESC LIMIT 25",
			profile: "SELECT id FROM posts WHERE author_id = 'u' ORDER BY created_at DESC LIMIT 25",
			comments: "SELECT id FROM comments WHERE post_id = 'p' ORDER BY created_at LIMIT 25",
			downvoteLimit:
				"SELECT count(*) FROM votes WHERE target_author_id = 'a' AND user_id = 'u' AND value = -1 AND created_at > 0",
			notifications:
				"SELECT id FROM notifications WHERE user_id = 'u' ORDER BY created_at DESC LIMIT 25",
			following:
				"SELECT followee_id FROM follows WHERE follower_id = 'u' AND followee_type = 'user'",
			buildsByScore: 'SELECT post_id FROM builds ORDER BY build_score DESC LIMIT 25',
			news: 'SELECT id FROM news_items ORDER BY published_at DESC LIMIT 25',
			session: "SELECT user_id FROM sessions WHERE id = 'h'",
			identity:
				"SELECT user_id FROM identities WHERE provider = 'github' AND provider_user_id = '1'",
			career: "SELECT id FROM career_entries WHERE user_id = 'u' ORDER BY kind, sort_order"
		};
		for (const [name, sql] of Object.entries(cases)) {
			it(name, () => {
				const p = plan(sql);
				expect(p, p).not.toMatch(
					/SCAN (posts|comments|votes|notifications|follows|builds|news_items|sessions|identities|career_entries)\b(?! USING)/
				);
				expect(p, p).not.toMatch(/USE TEMP B-TREE FOR ORDER BY/);
			});
		}
	});
});
