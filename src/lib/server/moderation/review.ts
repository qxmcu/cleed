import { ulid } from '../../shared/ulid.ts';
import { Db } from '../db.ts';
import { notify } from '../notify/notify.ts';
import { actionFor, confident, estimateNeurons, type Rubric, type Thresholds } from './policy.ts';
import { LLAMA_GUARD_MODEL } from './llamaguard.ts';
import { moderationProvider } from './provider.ts';

const BUDGET = 10_000;
const MAX_LINKS = 25;

export function contentTarget(target: string) {
	const match = /^(post|comment):([0-9A-Z]{26})$/.exec(target);
	return match
		? ({
				type: match[1] as 'post' | 'comment',
				table: match[1] === 'post' ? 'posts' : 'comments',
				id: match[2]!
			} as const)
		: null;
}

/** A decision target: content, or a member's profile (user:<id>) for profile reports. */
export function decisionTarget(target: string) {
	const content = contentTarget(target);
	if (content) return content;
	const match = /^user:([0-9A-Z]{26})$/.exec(target);
	return match ? ({ type: 'user', table: 'users', id: match[1]! } as const) : null;
}

export async function control<T>(db: Db, key: string, fallback: T): Promise<T> {
	const row = await db.first<{ value: string }>(
		'SELECT value FROM moderation_controls WHERE key = ?',
		key
	);
	return row ? (JSON.parse(row.value) as T) : fallback;
}

function nextDay(now: number) {
	return (Math.floor(now / 86_400_000) + 1) * 86_400_000;
}

/** /moderation/suggest (tone and Mature hints) has its own small daily budget (M13). */
export const SUGGEST_BUDGET = 1_500;
const SUGGEST_TEXT_MAX = 4000;

async function reserve(
	env: Env,
	text: string,
	guard: boolean,
	now: number,
	pool: 'moderation' | 'suggest' = 'moderation'
) {
	// A local estimate is reserved atomically before dispatch. Cloudflare usage is authoritative.
	const units = estimateNeurons(text, guard);
	const day = new Date(now).toISOString().slice(0, 10);
	const key = (pool === 'suggest' ? 'ai_suggest_neurons:' : 'ai_neurons:') + day;
	const row = await env.DB.prepare(
		`INSERT INTO counters (key, value) VALUES (?, ?)
		  ON CONFLICT(key) DO UPDATE SET value = value + excluded.value
		  WHERE value + excluded.value <= ? RETURNING value`
	)
		.bind(key, units, pool === 'suggest' ? SUGGEST_BUDGET : BUDGET)
		.first();
	return !!row;
}

async function rubricSettings(db: Db) {
	const [thresholds, version] = await Promise.all([
		control<Thresholds>(db, 'thresholds', {}),
		control<string | null>(db, 'rubric', null)
	]);
	const versioned = version
		? await db.first<{ prompt: string }>(
				'SELECT prompt FROM moderation_rubrics WHERE id = ?',
				version
			)
		: null;
	return { thresholds, version, guidance: versioned?.prompt };
}

function extractLinks(text: string): URL[] {
	const candidates = text.match(/(?:https?:\/\/|www\.)[^\s<>"')\]]+/gi) ?? [];
	const urls = new Map<string, URL>();
	for (const candidate of candidates.slice(0, MAX_LINKS)) {
		try {
			const url = new URL(candidate.startsWith('www.') ? 'https://' + candidate : candidate);
			if (!url.username && !url.password) urls.set(url.href, url);
		} catch {
			// Invalid links are not sent to the provider.
		}
	}
	return [...urls.values()];
}

async function checkLinks(env: Env, db: Db, text: string) {
	const links = extractLinks(text);
	if (!links.length) return 'clear';
	const blocked = await control<string[]>(db, 'blocked_hosts', []);
	if (
		links.some((url) => {
			const hostname = url.hostname.replace(/\.$/, '');
			return blocked.some((host) => hostname === host || hostname.endsWith('.' + host));
		})
	)
		return 'malware';
	if (!import.meta.env.PROD || env.APP_ENV !== 'production' || !env.SAFE_BROWSING_KEY)
		return 'clear';
	try {
		const endpoint = new URL('https://safebrowsing.googleapis.com/v4/threatMatches:find');
		endpoint.searchParams.set('key', env.SAFE_BROWSING_KEY);
		const response = await fetch(endpoint, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				client: { clientId: 'cleed', clientVersion: '1.0' },
				threatInfo: {
					threatTypes: ['MALWARE'],
					platformTypes: ['ANY_PLATFORM'],
					threatEntryTypes: ['URL'],
					threatEntries: links.map(({ href }) => ({ url: href }))
				}
			}),
			signal: AbortSignal.timeout(3000)
		});
		if (!response.ok) return 'retry';
		const result = await response.json<{ matches?: { threatType?: string }[] }>();
		return result.matches?.some(({ threatType }) => threatType === 'MALWARE') ? 'malware' : 'clear';
	} catch {
		return 'retry';
	}
}

type Submission = {
	text: string;
	version: number;
	status: string;
	community_id: string | null;
	flair: string | null;
	author_id: string | null;
};

async function readSubmission(db: Db, target: NonNullable<ReturnType<typeof contentTarget>>) {
	return target.type === 'post'
		? db.first<Submission>(
				`SELECT concat_ws(char(10), title, body, link_url,
				(SELECT group_concat(value, char(10)) FROM json_each((SELECT links FROM builds WHERE post_id = p.id)))) AS text,
				moderation_version AS version, status, community_id, flair, author_id FROM posts p WHERE id = ?`,
				target.id
			)
		: db.first<Submission>(
				`SELECT c.body AS text, c.moderation_version AS version, c.status, p.community_id,
				        NULL AS flair, c.author_id
			 FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = ?`,
				target.id
			);
}

export async function reviewContent(env: Env, key: string, now = Date.now()) {
	const target = contentTarget(key);
	if (!target) return;
	const db = new Db(env.DB);
	const submission = await readSubmission(db, target);
	if (!submission || ['removed', 'deleted'].includes(submission.status)) {
		await db.run('DELETE FROM moderation_backlog WHERE target = ?', key);
		return;
	}
	const settings = await rubricSettings(db);
	const communityRules = submission.community_id
		? await db.all<{ title: string; text: string }>(
				'SELECT title, text FROM community_rules WHERE community_id = ? ORDER BY position LIMIT 10',
				submission.community_id
			)
		: [];
	// Community rules go to the model as data in the user turn, never in the system prompt (M10).
	const guidance = settings.guidance ?? '';
	const link = await checkLinks(env, db, submission.text);
	let rubric: Rubric | null = null;
	let model = LLAMA_GUARD_MODEL;
	let safety: string[] = [];
	let failed = false;
	if (link !== 'malware') {
		const provider = moderationProvider(env, import.meta.env.PROD);
		if (await reserve(env, submission.text, true, now)) {
			const [guard, classified] = await Promise.all([
				provider.guard(submission.text),
				provider.rubric(submission.text, guidance, communityRules)
			]);
			rubric = classified.result;
			model = LLAMA_GUARD_MODEL + ' + ' + classified.model;
			safety = guard.ok ? guard.labels : [];
			failed = !guard.ok || !rubric;
		} else {
			failed = true;
		}
	}
	const result = actionFor(failed ? null : rubric, safety, link === 'malware', settings.thresholds);
	const unverified = failed || link === 'retry';
	const disposition =
		result === 'held' && (unverified || submission.status !== 'live') ? 'review' : result;
	// A flair suggestion for the author only: confident, on a post, and different from the flair
	// it already has (M3).
	const suggestedFlair =
		target.type === 'post' &&
		rubric?.wrong_flair &&
		rubric.wrong_flair !== submission.flair &&
		confident(rubric, 'wrong_flair', settings.thresholds)
			? rubric.wrong_flair
			: null;
	// The AI budget ran out, a model was down or a link couldn't be checked: the item waits in
	// the backlog for the next run. No label, nothing shown to the author, no human queue
	// (decision 10; M13). A definite safety result still goes to humans.
	if (unverified && result !== 'removed' && !safety.length) {
		await env.DB.prepare(
			`INSERT INTO moderation_backlog (target, retry_at) SELECT ?, ?
			  WHERE EXISTS (SELECT 1 FROM ${target.table} WHERE id = ? AND moderation_version = ? AND status IN ('live', 'held'))
			 ON CONFLICT(target) DO UPDATE SET retry_at = excluded.retry_at`
		)
			.bind(key, nextDay(now), target.id, submission.version)
			.run();
		return;
	}
	const labels = [
		...safety,
		...(rubric
			? [
					...(
						['spam', 'zero_effort', 'self_promo', 'personal_attack', 'mature', 'doxxing'] as const
					).filter((key) => rubric[key]),
					...(suggestedFlair ? ['wrong_flair'] : [])
				]
			: []),
		...(link === 'malware' ? ['malware'] : [])
	];
	const current = `EXISTS (SELECT 1 FROM ${target.table} WHERE id = ? AND moderation_version = ? AND status IN ('live', 'held'))`;
	const labelId = ulid(now);
	const statements = [
		env.DB.prepare(
			`INSERT INTO ai_labels (id, target, model, rubric_version, labels, confidence, reason, needs_human, content_version, suggested_flair, disposition, created_at)
			 SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE ${current}`
		).bind(
			labelId,
			key,
			model,
			settings.version,
			JSON.stringify(labels),
			rubric?.confidence ?? null,
			unverified ? 'Needs human review.' : (rubric?.reason ?? null),
			result !== 'live' || unverified ? 1 : 0,
			submission.version,
			suggestedFlair,
			disposition,
			now,
			target.id,
			submission.version
		)
	];
	if (disposition === 'removed' || disposition === 'held') {
		const allowed = result === 'removed' ? "('live', 'held')" : "('live')";
		statements.push(
			env.DB.prepare(
				`UPDATE ${target.table} SET status = ? WHERE id = ? AND moderation_version = ? AND status IN ${allowed} AND EXISTS (SELECT 1 FROM ai_labels WHERE id = ?)`
			).bind(disposition, target.id, submission.version, labelId)
		);
	}
	if (result === 'live' && !unverified && submission.status === 'held') {
		// An edit that passes the check lifts a hold the AI placed, never one a moderator placed
		// or one waiting on the builder queue or a human check (6·L10).
		statements.push(
			env.DB.prepare(
				`UPDATE ${target.table} SET status = 'live' WHERE id = ? AND moderation_version = ? AND status = 'held'
				 ${target.type === 'post' ? 'AND held_reason IS NULL' : ''} AND EXISTS (SELECT 1 FROM ai_labels WHERE id = ?)
				 AND coalesce((SELECT max(created_at) FROM ai_labels WHERE target = ? AND disposition = 'held' AND id < ?), 0)
				   > coalesce((SELECT max(created_at) FROM moderation_actions WHERE target = ? AND action = 'hold'), 0)`
			).bind(target.id, submission.version, labelId, key, labelId, key)
		);
	}
	if (unverified && result !== 'removed') {
		statements.push(
			env.DB.prepare(
				`INSERT INTO moderation_backlog (target, retry_at) SELECT ?, ? WHERE ${current}
			 ON CONFLICT(target) DO UPDATE SET retry_at = excluded.retry_at`
			).bind(key, nextDay(now), target.id, submission.version)
		);
	} else {
		statements.push(
			env.DB.prepare(
				'DELETE FROM moderation_backlog WHERE target = ? AND EXISTS (SELECT 1 FROM ai_labels WHERE id = ?)'
			).bind(key, labelId)
		);
	}
	statements.push(
		env.DB.prepare(
			`UPDATE ai_labels SET needs_human = 0 WHERE target = ? AND id < ? AND EXISTS (SELECT 1 FROM ai_labels WHERE id = ?)`
		).bind(key, labelId, labelId)
	);
	const results = await env.DB.batch(statements);
	// The author is told when the AI holds or removes their content, with why and how to appeal
	// (blueprint › AI moderation; M12).
	const hidden =
		(disposition === 'removed' || disposition === 'held') && !!results[1]?.meta.changes;
	if (hidden && submission.author_id) {
		const noun = target.type === 'post' ? 'post' : 'comment';
		await notify(env, {
			userId: submission.author_id,
			type: 'mod_action',
			target: key,
			text:
				disposition === 'held'
					? `Your ${noun} was moved to review because ${aiReason(labels)}. A human will check it within 24 h.`
					: `Your ${noun} was hidden because ${aiReason(labels)}. You can appeal.`,
			url: '/appeal/' + labelId
		}).catch(() => undefined);
	}
	if (disposition === 'removed' || disposition === 'held' || submission.status === 'held')
		await discordQueueAlert(env, key);
}

/** A plain-words reason for the author, from the labels (never the model's free text). */
function aiReason(labels: string[]): string {
	if (labels.includes('malware')) return 'a link in it looked like malware';
	if (labels.includes('doxxing')) return 'it looked like it shared someone’s private details';
	if (labels.includes('spam')) return 'it looked like spam';
	if (labels.includes('child_sexual_exploitation')) return 'it may break the law';
	return 'an automatic check flagged it';
}

async function discordQueueAlert(env: Env, key: string) {
	if (!import.meta.env.PROD || env.APP_ENV !== 'production' || !env.MODERATION_DISCORD_WEBHOOK)
		return;
	try {
		const url = new URL(env.MODERATION_DISCORD_WEBHOOK);
		if (
			url.origin !== 'https://discord.com' ||
			!/^\/api\/webhooks\/\d+\/[\w-]+$/.test(url.pathname)
		)
			return;
		await fetch(url, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				content: `Moderation review: ${env.PUBLIC_ORIGIN}/admin/items/${key}`,
				allowed_mentions: { parse: [] }
			}),
			redirect: 'error',
			signal: AbortSignal.timeout(3000)
		});
	} catch {
		// Queue remains authoritative when Discord is unavailable.
	}
}

export async function clearBacklog(env: Env, now = Date.now()) {
	const due = await new Db(env.DB).all<{ target: string }>(
		'SELECT target FROM moderation_backlog WHERE retry_at <= ? ORDER BY retry_at, target LIMIT 3',
		now
	);
	const results = await Promise.allSettled(
		due.map(({ target }) => reviewContent(env, target, now))
	);
	return { checked: results.filter((item) => item.status === 'fulfilled').length };
}

export async function moderationWordLists(env: Env) {
	const db = new Db(env.DB);
	const lists = await db.all<{ key: string; value: string }>(
		"SELECT key, value FROM moderation_controls WHERE key IN ('swear_words', 'slur_words')"
	);
	const words = (key: string) => {
		const setting = lists.find((item) => item.key === key);
		return setting ? (JSON.parse(setting.value) as string[]) : [];
	};
	const slurs = words('slur_words');
	return { always: slurs, masked: [...slurs, ...words('swear_words')] };
}

export async function suggest(env: Env, kind: 'tone' | 'mature', text: string) {
	const now = Date.now();
	// Hints only need the start of the text, and never touch the moderation budget.
	text = text.slice(0, SUGGEST_TEXT_MAX);
	if (!(await reserve(env, text, false, now, 'suggest'))) return false;
	const { thresholds, guidance } = await rubricSettings(new Db(env.DB));
	const { result } = await moderationProvider(env, import.meta.env.PROD).rubric(text, guidance);
	const label = kind === 'tone' ? 'personal_attack' : 'mature';
	return !!result?.[label] && confident(result, label, thresholds);
}
