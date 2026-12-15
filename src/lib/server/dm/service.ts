// Direct messages: conversations, requests, messages, reactions, read state and reports.
// Message text is encrypted at rest with DATA_KEY (not end-to-end). Every change bumps the
// conversation's version; clients fetch what changed since the version they have, after a ping
// from the live relay or on a slow poll.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { ApiError, errors } from '../errors.ts';
import { encrypt, decrypt } from '../crypto.ts';
import { ulid } from '../../shared/ulid.ts';
import { maskText } from '../content/swears.ts';
import { masksSwears, isUnverifiedNew } from '../permissions.ts';
import { notify } from '../notify/notify.ts';
import { notifyModerators } from '../moderation/alerts.ts';
import { unfurl, type LinkMeta } from '../content/unfurl.ts';
import { latestConsent } from '../consent.ts';
import { uploadsEnabled } from '../media/store.ts';
import { signedDmMediaUrl } from '../media/serve.ts';
import { REPORT_REASONS } from '../../shared/reports.ts';
import { URGENT_REASONS } from '../api/reports.ts';
import {
	DM_EDIT_WINDOW_MS,
	DM_NEW_ACCOUNT_MS,
	DM_PAGE,
	DM_REACTIONS,
	DM_REPORT_CONTEXT,
	DM_REQUESTS_PER_DAY,
	DM_TEXT_MAX,
	TEEN_SAFETY_NOTICE,
	URL_PATTERN,
	dmAllows,
	type DmTeen
} from '../../shared/dm.ts';
import {
	eligibility,
	ELIGIBILITY_MESSAGE,
	isMinor,
	mutualFollow,
	pairKey,
	type Person
} from './rules.ts';
import { checkDmMessage } from './safety.ts';
import { publish, kick } from './relay.ts';
import { libraryGif } from '../content/gifs.ts';
import { GIPHY_KEY, giphyEnabled, giphyUrl, verifyGiphy } from '../content/giphy.ts';
import { archiveBefore, deleteOrphanDmMedia, type ArchivedMessage } from './storage.ts';

type Wait = (p: Promise<unknown>) => void;

/** Push and Telegram for a new message, unless the receiver muted this conversation. */
async function notifyDm(
	env: Env,
	n: {
		userId: string;
		type: 'dm' | 'dm_request';
		actorId: string;
		conversationId: string;
		text: string;
	}
) {
	const member = await env.DB.prepare(
		'SELECT muted FROM dm_members WHERE conversation_id = ? AND user_id = ?'
	)
		.bind(n.conversationId, n.userId)
		.first<{ muted: number }>();
	if (!member || member.muted) return;
	await notify(env, {
		userId: n.userId,
		type: n.type,
		actorId: n.actorId,
		target: `dm:${n.conversationId}`,
		groupKey: `dm:${n.conversationId}`,
		text: n.text,
		url: `/messages/${n.conversationId}`
	});
}

type ConversationRow = {
	id: string;
	pair_key: string;
	requester_id: string | null;
	state: 'request' | 'active' | 'declined' | 'closed';
	teen: DmTeen;
	trusted_id: string | null;
	last_seq: number;
	request_seq: number;
	version: number;
	last_message_at: number | null;
	created_at: number;
	kind: 'direct' | 'group';
	name: string | null;
	community_id: string | null;
	group_access: 'community' | 'invite' | null;
	member_count: number;
};
type MemberRow = {
	folder: 'inbox' | 'requests' | 'hidden';
	last_read_seq: number;
	unread: number;
	cleared_seq: number;
	muted: number;
	role: 'owner' | 'mod' | 'member';
};
export type { ConversationRow, MemberRow, Wait };
type MessageRow = {
	id: string;
	seq: number;
	sender_id: string | null;
	kind: 'text' | 'image' | 'system';
	body_enc: string | null;
	reply_to: string | null;
	media_sha: string | null;
	media_alt: string | null;
	link_meta: string | null;
	edited_at: number | null;
	deleted_at: number | null;
	version: number;
	created_at: number;
};

export type DmMessage = {
	id: string;
	seq: number;
	senderId: string | null;
	mine: boolean;
	kind: 'text' | 'image' | 'system';
	text: string | null;
	deleted: boolean;
	edited: boolean;
	editable: boolean;
	replyTo: { id: string; text: string | null; senderId: string | null } | null;
	/** gif: an animated GIF (GIPHY or the Cleed set), shown after a tap when the viewer asks. */
	image: { sha: string; alt: string; url: string | null; gif: boolean } | null;
	/** A chat photo past its 30 days: the file is gone, the alt text stays. */
	expired: { alt: string } | null;
	/** Packed into a compressed archive block (90+ days old): read-only. */
	archived: boolean;
	link: LinkMeta | null;
	reactions: { emoji: string; count: number; mine: boolean }[];
	version: number;
	createdAt: number;
};

const otherId = (pair: string, me: string) => pair.split(':').find((id) => id !== me) ?? me;

function fail(reason: keyof typeof ELIGIBILITY_MESSAGE): never {
	throw new ApiError(
		reason === 'signed_out' ? 401 : 403,
		`dm_${reason}`,
		ELIGIBILITY_MESSAGE[reason]
	);
}

async function person(db: Db, id: string) {
	return db.first<Person & { handle: string; display_name: string; avatar_key: string | null }>(
		'SELECT id, status, age_band, handle, display_name, avatar_key FROM users WHERE id = ?',
		id
	);
}

/** Checkpoint: before the first message, the member reads how messages work and ticks the box. */
export async function requireDmTerms(env: Env, me: SessionUser) {
	const c = await latestConsent(env, me.id, 'dm_terms');
	if (c?.action !== 'given')
		throw new ApiError(428, 'dm_terms_required', 'Read how messages work first.');
}

function cleanText(raw: unknown): string {
	if (typeof raw !== 'string') return '';
	return raw.replace(/\r\n?/g, '\n').trim().slice(0, DM_TEXT_MAX);
}

function checkContent(teen: DmTeen, text: string) {
	if (!dmAllows(teen, false).links && URL_PATTERN.test(text))
		throw errors.badRequest('Links are off in teen chats.', 'dm_links_off');
}

export async function loadMembership(db: Db, me: SessionUser, conversationId: string) {
	const row = await db.first<ConversationRow & MemberRow>(
		`SELECT c.*, m.folder, m.last_read_seq, m.unread, m.cleared_seq, m.muted, m.role
		   FROM dm_members m JOIN dm_conversations c ON c.id = m.conversation_id
		  WHERE m.conversation_id = ? AND m.user_id = ?`,
		conversationId,
		me.id
	);
	if (!row) throw errors.notFound();
	return row;
}

/** Can `me` send in this conversation right now? Rechecks blocks, ages and Trusted colleague. */
async function sendable(db: Db, me: SessionUser, c: ConversationRow & Partial<MemberRow>) {
	if (c.state === 'closed') throw new ApiError(403, 'dm_closed', 'This conversation is closed.');
	if (c.kind === 'group') {
		// Group members send once they've joined (an invitation waits in Requests until then).
		if (c.folder === 'requests')
			throw new ApiError(409, 'dm_waiting', 'Join the group to send messages.');
		if (me.status !== 'active') throw errors.forbidden();
		// Groups never mix ages: a member who turned 18 can read and leave a teen group, not send.
		if ((c.teen !== 'none') !== isMinor(me))
			throw new ApiError(403, 'dm_closed', 'This group is for members under 18.');
		return null;
	}
	if (c.state !== 'active')
		throw new ApiError(
			409,
			'dm_waiting',
			c.requester_id === me.id
				? 'You can send more once they accept your request.'
				: 'Accept the request to reply.'
		);
	const other = await person(db, otherId(c.pair_key, me.id));
	const e = await eligibility(db, me, other);
	if (!e.ok) fail(e.reason);
	if (c.teen === 'mixed' && !e.trustedId) fail('teen_rules');
	return other!;
}

/** Statements that append one message and update every member. */
/** How long a group member with unread messages goes without their row being touched again. */
export const GROUP_FANOUT_MS = 30 * 60_000;

export function appendStatements(
	env: Env,
	c: { id: string },
	m: {
		id: string;
		sender: string | null;
		kind: 'text' | 'image' | 'system';
		bodyEnc: string | null;
		replyTo?: string | null;
		mediaSha?: string | null;
		mediaAlt?: string | null;
		clientId?: string | null;
		now: number;
	}
) {
	return [
		env.DB.prepare(
			`UPDATE dm_conversations SET last_seq = last_seq + 1, version = version + 1, last_message_at = ? WHERE id = ?`
		).bind(m.now, c.id),
		env.DB.prepare(
			`INSERT INTO dm_messages (id, conversation_id, seq, sender_id, kind, body_enc, reply_to, media_sha, media_alt, client_id, version, created_at)
			 SELECT ?, id, last_seq, ?, ?, ?, ?, ?, ?, ?, version, ? FROM dm_conversations WHERE id = ?`
		).bind(
			m.id,
			m.sender,
			m.kind,
			m.bodyEnc,
			m.replyTo ?? null,
			m.mediaSha ?? null,
			m.mediaAlt ?? null,
			m.clientId ?? null,
			m.now,
			c.id
		),
		// The sender has read everything up to their own message; the other member gets +1 unread.
		// Groups (up to 250 people) would write every member's row on every message, so there a
		// member who already has unread messages is only touched again after GROUP_FANOUT_MS: their
		// unread count reads "at least 1" and the inbox order lags by at most that long. Reading the
		// chat recounts exactly.
		env.DB.prepare(
			`UPDATE dm_members SET last_message_at = ?2,
			   last_read_seq = CASE WHEN user_id = ?1 THEN (SELECT last_seq FROM dm_conversations WHERE id = ?3) ELSE last_read_seq END,
			   unread = CASE WHEN user_id = ?1 OR ?4 = 'system' THEN unread ELSE unread + 1 END,
			   folder = CASE WHEN folder = 'hidden' THEN 'inbox' ELSE folder END,
			   -- Group members this message reaches (at most once per GROUP_FANOUT_MS each) are
			   -- queued for a push; direct chats notify straight away instead (7·M10).
			   notify_due = CASE WHEN user_id != ?1 AND ?4 != 'system' AND muted = 0 AND folder != 'requests'
			                 AND (SELECT kind FROM dm_conversations WHERE id = ?3) = 'group' THEN 1 ELSE notify_due END
			 WHERE conversation_id = ?3
			   AND (user_id = ?1 OR unread = 0 OR last_message_at < ?2 - ?5
			        OR (SELECT kind FROM dm_conversations WHERE id = ?3) != 'group')`
		).bind(m.sender ?? '', m.now, c.id, m.kind, GROUP_FANOUT_MS)
	];
}

export async function bodyEnc(env: Env, text: string) {
	return encrypt(text, env.DATA_KEY);
}

// ───────────────────────────── Starting a conversation ─────────────────────────────

export async function startConversation(
	env: Env,
	db: Db,
	me: SessionUser,
	input: { to?: unknown; text?: unknown },
	wait: Wait,
	now = Date.now()
): Promise<{ id: string; state: string }> {
	await requireDmTerms(env, me);
	const to = typeof input.to === 'string' ? input.to : '';
	const other = await db.first<Person & { handle: string; display_name: string; prefs: string }>(
		'SELECT id, status, age_band, handle, display_name, prefs FROM users WHERE id = ? OR handle = ?',
		to,
		to
	);
	const e = await eligibility(db, me, other);
	if (!e.ok) fail(e.reason);
	const existing = await db.first<{ id: string; state: string }>(
		'SELECT id, state FROM dm_conversations WHERE pair_key = ?',
		pairKey(me.id, other!.id)
	);
	if (existing?.state === 'declined') {
		// The person who declined is now starting the chat: that accepts the old request.
		const mine = await db.first<{ requester_id: string }>(
			'SELECT requester_id FROM dm_conversations WHERE id = ?',
			existing.id
		);
		if (mine && mine.requester_id !== me.id) {
			await answerRequest(env, db, me, existing.id, 'accept', () => undefined);
			return { id: existing.id, state: 'active' };
		}
	}
	if (existing && existing.state !== 'closed') return existing;

	const text = cleanText(input.text);
	if (!text) throw errors.badRequest('Write a message first.', 'dm_empty');
	checkContent(e.teen, text);

	if (e.mode === 'request') {
		const sent = await db.first<{ n: number }>(
			`SELECT count(*) AS n FROM dm_conversations INDEXED BY dm_conversations_requested
			  WHERE requester_id = ? AND requested_at >= ?`,
			me.id,
			now - 86_400_000
		);
		if ((sent?.n ?? 0) >= DM_REQUESTS_PER_DAY)
			throw new ApiError(
				429,
				'dm_request_limit',
				`You can send ${DM_REQUESTS_PER_DAY} message requests a day. Try again tomorrow.`
			);
		// First messages from new accounts get a spam check before they're delivered.
		if (now - me.createdAt < DM_NEW_ACCOUNT_MS || isUnverifiedNew(me, now)) {
			const check = await checkDmMessage(env, text, { teen: false, firstFromNew: true });
			if (check.spam)
				throw errors.badRequest(
					'This looks like spam, so it wasn’t sent. Say who you are and why you’re writing.',
					'dm_spam'
				);
		}
	}

	const id = existing?.id ?? ulid(now);
	const direct = e.mode === 'direct';
	const statements: D1PreparedStatement[] = [];
	if (existing) {
		// A closed conversation (for example a removed Trusted colleague) opens again.
		statements.push(
			env.DB.prepare(
				`UPDATE dm_conversations SET state = ?, requester_id = ?, teen = ?, trusted_id = ?,
				 requested_at = ?, request_seq = CASE WHEN ? THEN request_seq ELSE last_seq + 1 END WHERE id = ?`
			).bind(
				direct ? 'active' : 'request',
				me.id,
				e.teen,
				e.trustedId,
				direct ? null : now,
				direct ? 1 : 0,
				id
			),
			env.DB.prepare(
				`UPDATE dm_members SET folder = CASE WHEN user_id = ? OR ? THEN 'inbox' ELSE 'requests' END WHERE conversation_id = ?`
			).bind(me.id, direct ? 1 : 0, id)
		);
	} else {
		statements.push(
			env.DB.prepare(
				`INSERT INTO dm_conversations (id, pair_key, requester_id, state, teen, trusted_id, requested_at, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
			).bind(
				id,
				pairKey(me.id, other!.id),
				me.id,
				direct ? 'active' : 'request',
				e.teen,
				e.trustedId,
				direct ? null : now,
				now
			),
			env.DB.prepare(
				`INSERT INTO dm_members (conversation_id, user_id, folder, last_message_at) VALUES (?, ?, 'inbox', ?), (?, ?, ?, ?)`
			).bind(id, me.id, now, id, other!.id, direct ? 'inbox' : 'requests', now)
		);
	}
	if (e.teen !== 'none')
		statements.push(
			...appendStatements(
				env,
				{ id },
				{
					id: ulid(now),
					sender: null,
					kind: 'system',
					bodyEnc: await bodyEnc(env, TEEN_SAFETY_NOTICE),
					now
				}
			)
		);
	const messageId = ulid(now + 1);
	statements.push(
		...appendStatements(
			env,
			{ id },
			{
				id: messageId,
				sender: me.id,
				kind: 'text',
				bodyEnc: await bodyEnc(env, text),
				now: now + 1
			}
		)
	);
	await env.DB.batch(statements);

	wait(
		notifyDm(env, {
			userId: other!.id,
			type: direct ? 'dm' : 'dm_request',
			actorId: me.id,
			conversationId: id,
			text: direct ? `New message from ${me.displayName}` : `${me.displayName} wants to message you`
		}).catch(() => {})
	);
	afterSend(env, db, wait, { id, teen: e.teen }, me, { id: messageId, text });
	return { id, state: direct ? 'active' : 'request' };
}

// ───────────────────────────── Group notifications ─────────────────────────────

/** Group members told right after a message; the rest wait for the group-notify job. */
export const GROUP_NOTIFY_INLINE = 2;
/** Members told per run of the group-notify job (each costs a few queries). */
export const GROUP_NOTIFY_JOB = 12;

/**
 * Sends the pushes queued by group messages and invites (dm_members.notify_due): claims a few
 * members at once, so two runs never notify the same member twice. No message text is sent,
 * only the group's name, and a member who muted the group is skipped.
 */
export async function notifyGroups(
	env: Env,
	opts: { budget: number; flush?: boolean },
	now = Date.now()
): Promise<number> {
	const claimed = await env.DB.prepare(
		`UPDATE dm_members SET notify_due = 0
		  WHERE rowid IN (SELECT rowid FROM dm_members INDEXED BY dm_members_notify_due WHERE notify_due = 1 LIMIT ?)
		  RETURNING conversation_id, user_id, folder, muted`
	)
		.bind(opts.budget)
		.all<{ conversation_id: string; user_id: string; folder: string; muted: number }>();
	const rows = claimed.results.filter((r) => !r.muted);
	if (!rows.length) return 0;
	const ids = [...new Set(rows.map((r) => r.conversation_id))];
	const names = await env.DB.prepare(
		`SELECT id, name FROM dm_conversations WHERE id IN (${ids.map(() => '?').join(',')})`
	)
		.bind(...ids)
		.all<{ id: string; name: string | null }>();
	for (const r of rows) {
		const name = names.results.find((n) => n.id === r.conversation_id)?.name ?? 'a group';
		const invite = r.folder === 'requests';
		await notify(
			env,
			{
				userId: r.user_id,
				type: invite ? 'dm_request' : 'dm',
				target: `dm:${r.conversation_id}`,
				groupKey: `dm:${r.conversation_id}`,
				text: invite ? `You were added to ${name}` : `New messages in ${name}`,
				url: invite ? '/messages?folder=requests' : `/messages/${r.conversation_id}`
			},
			now,
			{ flush: opts.flush ?? true }
		).catch(() => undefined);
	}
	return rows.length;
}

// ───────────────────────────── Requests ─────────────────────────────

export async function answerRequest(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	answer: 'accept' | 'decline',
	wait: Wait
) {
	const c = await loadMembership(db, me, conversationId);
	// A declined request can still be accepted later by the person who declined it.
	const open = c.state === 'request' || (c.state === 'declined' && answer === 'accept');
	if (!open || c.requester_id === me.id) throw errors.notFound();
	if (answer === 'accept') {
		await requireDmTerms(env, me);
		const other = await person(db, otherId(c.pair_key, me.id));
		const e = await eligibility(db, me, other);
		if (!e.ok) fail(e.reason);
	}
	// Declining is silent: the sender still sees "Waiting for them to accept", and the messages
	// are not marked read (no "Seen" for something nobody opened).
	await env.DB.batch([
		env.DB.prepare(
			'UPDATE dm_conversations SET state = ?, version = version + 1 WHERE id = ?'
		).bind(answer === 'accept' ? 'active' : 'declined', c.id),
		answer === 'accept'
			? env.DB.prepare(
					"UPDATE dm_members SET folder = 'inbox', unread = 0, last_read_seq = ? WHERE conversation_id = ? AND user_id = ?"
				).bind(c.last_seq, c.id, me.id)
			: env.DB.prepare(
					"UPDATE dm_members SET folder = 'hidden', unread = 0 WHERE conversation_id = ? AND user_id = ?"
				).bind(c.id, me.id)
	]);
	if (answer === 'accept') wait(publish(env, c.id, { t: 'changed', v: c.version + 1 }));
	return { ok: true };
}

// ───────────────────────────── Sending and changing messages ─────────────────────────────

export async function sendMessage(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	input: { text?: unknown; replyTo?: unknown; image?: unknown; gif?: unknown; clientId?: unknown },
	wait: Wait,
	now = Date.now()
) {
	await requireDmTerms(env, me);
	const c = await loadMembership(db, me, conversationId);
	// A retry of a message that was already stored returns it instead of sending it again (7·M6).
	const clientId =
		typeof input.clientId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(input.clientId)
			? input.clientId
			: null;
	const repeat = async () => {
		if (!clientId) return null;
		const row = await db.first<{ id: string }>(
			'SELECT id FROM dm_messages WHERE conversation_id = ? AND sender_id = ? AND client_id = ?',
			c.id,
			me.id,
			clientId
		);
		return row ? ((await messagesById(env, db, me, c, [row.id]))[0] ?? null) : null;
	};
	const earlier = await repeat();
	if (earlier) return earlier;
	await sendable(db, me, c);
	const text = cleanText(input.text);
	let image =
		input.image && typeof input.image === 'object'
			? (input.image as { sha?: unknown; alt?: unknown })
			: null;
	const gif = input.gif && typeof input.gif === 'object' ? (input.gif as { sha?: unknown }) : null;
	if (gif) {
		// GIFs: any chat can send one from the Cleed GIF set. A GIF the sender uploaded counts
		// as a photo, so it follows the photo rules (off in chats with under-18s).
		if (!dmAllows(c.teen, uploadsEnabled(env), giphyEnabled(env)).gifs)
			throw errors.badRequest('GIFs aren’t available yet.', 'dm_gifs_off');
		const sha = typeof gif.sha === 'string' ? gif.sha : '';
		const lib = GIPHY_KEY.test(sha) ? null : await libraryGif(db, sha);
		if (GIPHY_KEY.test(sha)) {
			// GIPHY: rated G in any chat with an under-18, up to PG-13 between adults.
			const g = await verifyGiphy(env, sha, c.teen === 'none' ? 'pg-13' : 'g');
			image = { sha: g.key, alt: g.title };
		} else if (lib) image = { sha, alt: lib.title };
		else {
			if (!dmAllows(c.teen, uploadsEnabled(env), giphyEnabled(env)).photos)
				throw errors.badRequest('Pick a GIF from the Cleed GIF set.', 'dm_gif_library_only');
			const own = await db.first<{ mime: string }>(
				'SELECT mime FROM media WHERE sha256 = ? AND EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = media.sha256 AND u.user_id = ?)',
				sha,
				me.id
			);
			if (!own || own.mime !== 'image/gif')
				throw errors.badRequest('Upload the GIF again.', 'dm_media');
			image = { sha, alt: 'GIF' };
		}
	} else if (image) {
		if (!dmAllows(c.teen, uploadsEnabled(env), giphyEnabled(env)).photos)
			throw errors.badRequest('Photos are off in this chat.', 'dm_photos_off');
		const alt = typeof image.alt === 'string' ? image.alt.trim().slice(0, 300) : '';
		if (!alt)
			throw errors.badRequest(
				'Describe the photo for people using screen readers.',
				'alt_required'
			);
		const media =
			typeof image.sha === 'string'
				? await db.first(
						'SELECT 1 FROM media WHERE sha256 = ? AND EXISTS (SELECT 1 FROM media_uploads u WHERE u.sha256 = media.sha256 AND u.user_id = ?)',
						image.sha,
						me.id
					)
				: null;
		if (!media) throw errors.badRequest('Upload the photo again.', 'dm_media');
	}
	if (!image && !text) throw errors.badRequest('Write a message first.', 'dm_empty');
	checkContent(c.teen, text);
	const replyTo =
		typeof input.replyTo === 'string' &&
		(await db.first(
			'SELECT 1 FROM dm_messages WHERE id = ? AND conversation_id = ?',
			input.replyTo,
			c.id
		))
			? input.replyTo
			: null;
	const id = ulid(now);
	try {
		await env.DB.batch(
			appendStatements(env, c, {
				id,
				sender: me.id,
				kind: image ? 'image' : 'text',
				bodyEnc: text ? await bodyEnc(env, text) : null,
				replyTo,
				mediaSha: image ? (image.sha as string) : null,
				mediaAlt: image ? (image.alt as string).trim().slice(0, 300) : null,
				clientId,
				now
			})
		);
	} catch (problem) {
		// Two copies of the same send raced: the other one was stored, so return it.
		const stored = /UNIQUE/i.test(String(problem)) ? await repeat() : null;
		if (stored) return stored;
		throw problem;
	}
	wait(publish(env, c.id, { t: 'changed', v: c.version + 1 }));
	// The first few group members hear about it now; the group-notify job sends the rest.
	if (c.kind === 'group') wait(notifyGroups(env, { budget: GROUP_NOTIFY_INLINE }).catch(() => 0));
	const other = c.kind === 'group' ? null : otherId(c.pair_key, me.id);
	if (other)
		wait(
			notifyDm(env, {
				userId: other,
				type: 'dm',
				actorId: me.id,
				conversationId: c.id,
				text: `New message from ${me.displayName}`
			}).catch(() => {})
		);
	if (text) afterSend(env, db, wait, c, me, { id, text });
	const [message] = await messagesById(env, db, me, c, [id]);
	return message;
}

/** Link previews (safe unfurler) and safety checks, after the message is stored. */
function afterSend(
	env: Env,
	db: Db,
	wait: Wait,
	c: { id: string; teen: DmTeen },
	me: SessionUser,
	m: { id: string; text: string }
) {
	const url = dmAllows(c.teen, false).links ? URL_PATTERN.exec(m.text)?.[0] : undefined;
	if (url)
		wait(
			(async () => {
				const meta = await unfurl(env, url.startsWith('http') ? url : `https://${url}`).catch(
					() => null
				);
				if (!meta) return;
				await env.DB.batch([
					env.DB.prepare('UPDATE dm_conversations SET version = version + 1 WHERE id = ?').bind(
						c.id
					),
					env.DB.prepare(
						'UPDATE dm_messages SET link_meta = ?, version = (SELECT version FROM dm_conversations WHERE id = ?) WHERE id = ?'
					).bind(JSON.stringify(meta), c.id, m.id)
				]);
				const v = await db.first<{ version: number }>(
					'SELECT version FROM dm_conversations WHERE id = ?',
					c.id
				);
				await publish(env, c.id, { t: 'changed', v: v?.version ?? 0 });
			})()
		);
	if (c.teen !== 'none')
		wait(
			(async () => {
				const check = await checkDmMessage(env, m.text, { teen: true, firstFromNew: false });
				if (check.flags.length || check.needsHuman)
					await fileReport(env, db, {
						conversationId: c.id,
						reporterId: null,
						reason: 'grooming',
						note: check.flags.length
							? `AI flag: ${check.flags.join(', ')}`
							: 'AI check unavailable: needs human review',
						messageIds: [m.id],
						priority: check.flags.length ? 1 : 0,
						subjectId: me.id
					});
			})().catch((e) =>
				console.error(JSON.stringify({ level: 'error', event: 'dm_safety', message: String(e) }))
			)
		);
}

async function bump(
	env: Env,
	conversationId: string,
	messageId: string,
	set: string,
	...params: unknown[]
) {
	await env.DB.batch([
		env.DB.prepare('UPDATE dm_conversations SET version = version + 1 WHERE id = ?').bind(
			conversationId
		),
		env.DB.prepare(
			`UPDATE dm_messages SET ${set}, version = (SELECT version FROM dm_conversations WHERE id = ?) WHERE id = ?`
		).bind(...params, conversationId, messageId)
	]);
}

async function ownMessage(db: Db, me: SessionUser, messageId: string) {
	const row = await db.first<MessageRow & { conversation_id: string }>(
		`SELECT m.*, m.conversation_id FROM dm_messages m JOIN dm_members k
		   ON k.conversation_id = m.conversation_id AND k.user_id = ? WHERE m.id = ?`,
		me.id,
		messageId
	);
	if (!row) throw errors.notFound();
	return row;
}

export async function editMessage(
	env: Env,
	db: Db,
	me: SessionUser,
	messageId: string,
	raw: unknown,
	wait: Wait,
	now = Date.now()
) {
	const m = await ownMessage(db, me, messageId);
	if (m.sender_id !== me.id || m.kind !== 'text' || m.deleted_at) throw errors.forbidden();
	if (now - m.created_at > DM_EDIT_WINDOW_MS)
		throw new ApiError(409, 'dm_edit_window', 'Messages can be edited for 10 minutes.');
	const c = await loadMembership(db, me, m.conversation_id);
	await sendable(db, me, c);
	const text = cleanText(raw);
	if (!text) throw errors.badRequest('Write a message first.', 'dm_empty');
	checkContent(c.teen, text);
	await bump(
		env,
		c.id,
		m.id,
		'body_enc = ?, edited_at = ?, link_meta = NULL',
		await bodyEnc(env, text),
		now
	);
	wait(publish(env, c.id, { t: 'changed', v: c.version + 1 }));
	afterSend(env, db, wait, c, me, { id: m.id, text });
	return { ok: true };
}

export async function deleteMessage(
	env: Env,
	db: Db,
	me: SessionUser,
	messageId: string,
	scope: 'me' | 'all',
	wait: Wait,
	now = Date.now()
) {
	const m = await ownMessage(db, me, messageId);
	if (scope === 'me') {
		await db.run(
			'INSERT OR IGNORE INTO dm_hidden (user_id, message_id) VALUES (?, ?)',
			me.id,
			m.id
		);
		return { ok: true };
	}
	if (m.sender_id !== me.id || m.kind === 'system') throw errors.forbidden();
	// Copies already taken into a report stay with the report.
	await bump(
		env,
		m.conversation_id,
		m.id,
		'body_enc = NULL, media_sha = NULL, media_alt = NULL, link_meta = NULL, deleted_at = ?',
		now
	);
	await db.run('DELETE FROM dm_reactions WHERE message_id = ?', m.id);
	// A photo deleted for everyone leaves storage once no other message uses it (7·M5).
	if (m.media_sha) wait(deleteOrphanDmMedia(env, [m.media_sha]).catch(() => 0));
	wait(publish(env, m.conversation_id, { t: 'changed', v: 0 }));
	return { ok: true };
}

export async function react(
	env: Env,
	db: Db,
	me: SessionUser,
	messageId: string,
	emoji: unknown,
	wait: Wait
) {
	const m = await ownMessage(db, me, messageId);
	if (m.deleted_at || m.kind === 'system') throw errors.badRequest();
	const c = await loadMembership(db, me, m.conversation_id);
	await sendable(db, me, c);
	if (emoji === null)
		await db.run('DELETE FROM dm_reactions WHERE message_id = ? AND user_id = ?', m.id, me.id);
	else if (typeof emoji === 'string' && (DM_REACTIONS as readonly string[]).includes(emoji))
		await db.run(
			'INSERT INTO dm_reactions (message_id, user_id, emoji) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET emoji = excluded.emoji',
			m.id,
			me.id,
			emoji
		);
	else throw errors.badRequest();
	await bump(env, c.id, m.id, 'id = id');
	wait(publish(env, c.id, { t: 'changed', v: c.version + 1 }));
	return { ok: true };
}

export async function markRead(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	seq: unknown,
	wait: Wait
) {
	const c = await loadMembership(db, me, conversationId);
	const upTo =
		typeof seq === 'number' && Number.isSafeInteger(seq) ? Math.min(seq, c.last_seq) : c.last_seq;
	if (upTo <= c.last_read_seq && c.unread === 0) return { ok: true };
	await env.DB.batch([
		env.DB.prepare(
			`UPDATE dm_members SET last_read_seq = MAX(last_read_seq, ?),
			   unread = (SELECT count(*) FROM dm_messages WHERE conversation_id = ?2 AND seq > MAX(?1, dm_members.last_read_seq) AND sender_id IS NOT ?3 AND kind != 'system'),
			   notify_due = 0
			 WHERE conversation_id = ?2 AND user_id = ?3`
		).bind(upTo, c.id, me.id),
		// Pushes still waiting for this chat are dropped once it's read (7·M4).
		env.DB.prepare(
			`DELETE FROM notify_outbox WHERE id IN (SELECT id FROM notify_outbox INDEXED BY notify_outbox_user
			   WHERE user_id = ? AND json_extract(payload, '$.group') = ? LIMIT 50)`
		).bind(me.id, `dm:${c.id}`)
	]);
	if (readReceipts(me) && c.state === 'active')
		wait(publish(env, c.id, { t: 'read', u: me.id, seq: upTo }));
	return { ok: true };
}

export const readReceipts = (me: SessionUser) => me.prefs.dm?.readReceipts !== false;

/** "Delete conversation for me": hides everything so far; it comes back with a new message. */
export async function clearConversation(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	now = Date.now()
) {
	const c = await loadMembership(db, me, conversationId);
	// Clearing a group invitation declines it, instead of leaving a hidden member behind (7·L11).
	if (c.kind === 'group' && c.folder === 'requests') {
		await env.DB.batch([
			env.DB.prepare('DELETE FROM dm_members WHERE conversation_id = ? AND user_id = ?').bind(
				c.id,
				me.id
			),
			env.DB.prepare(
				`UPDATE dm_conversations SET member_count = (SELECT COUNT(*) FROM dm_members WHERE conversation_id = ?1) WHERE id = ?1`
			).bind(c.id)
		]);
		return { ok: true };
	}
	await db.run(
		`UPDATE dm_members SET cleared_seq = ?, cleared_at = ?, unread = 0, folder = 'hidden'
		  WHERE conversation_id = ? AND user_id = ?`,
		c.last_seq,
		now,
		c.id,
		me.id
	);
	return { ok: true };
}

export async function setMuted(db: Db, me: SessionUser, conversationId: string, muted: boolean) {
	await loadMembership(db, me, conversationId);
	await db.run(
		'UPDATE dm_members SET muted = ? WHERE conversation_id = ? AND user_id = ?',
		muted ? 1 : 0,
		conversationId,
		me.id
	);
	return { ok: true };
}

/** Called when a block is made: closes the socket for both and stops delivery. */
export async function onBlock(env: Env, db: Db, a: string, b: string) {
	const c = await db.first<{ id: string }>(
		'SELECT id FROM dm_conversations WHERE pair_key = ?',
		pairKey(a, b)
	);
	if (!c) return;
	await env.DB.batch([
		env.DB.prepare('UPDATE dm_conversations SET version = version + 1 WHERE id = ?').bind(c.id),
		// The blocker's unread count clears, and a request from the blocked person leaves Requests
		// (it can't be answered while the block stands), so no badge is stuck at 1 (7·M2).
		env.DB.prepare(
			`UPDATE dm_members SET unread = 0, folder = CASE WHEN folder = 'requests' THEN 'hidden' ELSE folder END
			 WHERE conversation_id = ? AND user_id = ?`
		).bind(c.id, a)
	]);
	await kick(env, c.id, null);
}

// ───────────────────────────── Reading ─────────────────────────────

async function decryptOrNull(env: Env, enc: string | null) {
	if (!enc) return null;
	try {
		return await decrypt(enc, env.DATA_KEY);
	} catch {
		return null;
	}
}

async function view(
	env: Env,
	db: Db,
	me: SessionUser,
	rows: MessageRow[],
	now = Date.now()
): Promise<DmMessage[]> {
	if (!rows.length) return [];
	const ids = rows.map((r) => r.id);
	const marks = ids.map(() => '?').join(',');
	const replyIds = [...new Set(rows.map((r) => r.reply_to).filter((x): x is string => !!x))];
	const shas = [...new Set(rows.map((r) => r.media_sha).filter((x): x is string => !!x))];
	const [reactions, replies, hidden, media] = await Promise.all([
		db.all<{ message_id: string; emoji: string; user_id: string }>(
			`SELECT message_id, emoji, user_id FROM dm_reactions WHERE message_id IN (${marks})`,
			...ids
		),
		replyIds.length
			? db.all<{
					id: string;
					body_enc: string | null;
					sender_id: string | null;
					deleted_at: number | null;
					kind: string;
				}>(
					`SELECT id, body_enc, sender_id, deleted_at, kind FROM dm_messages WHERE id IN (${replyIds.map(() => '?').join(',')})`,
					...replyIds
				)
			: [],
		db.all<{ message_id: string }>(
			`SELECT message_id FROM dm_hidden WHERE user_id = ? AND message_id IN (${marks})`,
			me.id,
			...ids
		),
		shas.length && uploadsEnabled(env) && env.MEDIA_ORIGIN
			? db.all<{ sha256: string; r2_key: string }>(
					`SELECT sha256, r2_key FROM media WHERE sha256 IN (${shas.map(() => '?').join(',')})`,
					...shas
				)
			: []
	]);
	// Chat images get short-lived signed links: callers load messages only for members of the
	// conversation, and the media host checks the signature (media/serve.ts).
	const signed = new Map(
		await Promise.all(
			media.map(async (m) => [m.sha256, await signedDmMediaUrl(env, m.r2_key, now)] as const)
		)
	);
	const mediaUrl = (sha: string) => {
		const giphy = GIPHY_KEY.exec(sha)?.[1];
		if (giphy) return giphyUrl(giphy);
		return signed.get(sha) ?? null;
	};
	const isGif = (sha: string) =>
		GIPHY_KEY.test(sha) || !!media.find((m) => m.sha256 === sha)?.r2_key.endsWith('.gif');
	const hiddenSet = new Set(hidden.map((h) => h.message_id));
	const mask = masksSwears(me);
	const show = (t: string | null) => (t && mask ? maskText(t) : t);
	const replyText = new Map<string, { text: string | null; senderId: string | null }>();
	for (const r of replies)
		replyText.set(r.id, {
			text: r.deleted_at
				? null
				: r.kind === 'image'
					? 'Photo'
					: show(await decryptOrNull(env, r.body_enc)),
			senderId: r.sender_id
		});
	const out: DmMessage[] = [];
	for (const r of rows) {
		if (hiddenSet.has(r.id)) continue;
		const counts = new Map<string, { count: number; mine: boolean }>();
		for (const x of reactions)
			if (x.message_id === r.id) {
				const v = counts.get(x.emoji) ?? { count: 0, mine: false };
				v.count++;
				v.mine ||= x.user_id === me.id;
				counts.set(x.emoji, v);
			}
		out.push({
			id: r.id,
			seq: r.seq,
			senderId: r.sender_id,
			mine: r.sender_id === me.id,
			kind: r.kind,
			text: r.deleted_at ? null : show(await decryptOrNull(env, r.body_enc)),
			deleted: !!r.deleted_at,
			edited: !!r.edited_at,
			editable:
				r.sender_id === me.id &&
				r.kind === 'text' &&
				!r.deleted_at &&
				now - r.created_at <= DM_EDIT_WINDOW_MS,
			replyTo: r.reply_to
				? { id: r.reply_to, ...(replyText.get(r.reply_to) ?? { text: null, senderId: null }) }
				: null,
			image:
				r.media_sha && !r.deleted_at
					? {
							sha: r.media_sha,
							alt: r.media_alt ?? '',
							url: mediaUrl(r.media_sha),
							gif: isGif(r.media_sha)
						}
					: null,
			expired:
				r.kind === 'image' && !r.media_sha && !r.deleted_at ? { alt: r.media_alt ?? '' } : null,
			archived: false,
			link: r.link_meta && !r.deleted_at ? (JSON.parse(r.link_meta) as LinkMeta) : null,
			reactions: [...counts].map(([emoji, v]) => ({ emoji, ...v })),
			version: r.version,
			createdAt: r.created_at
		});
	}
	return out;
}

/** Archived messages in the same shape as live ones (read-only, no reactions). */
async function archivedView(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	packed: ArchivedMessage[]
): Promise<DmMessage[]> {
	const gifs = [...new Set(packed.map((m) => m.g).filter((x): x is string => !!x))];
	const media =
		gifs.length && uploadsEnabled(env) && env.MEDIA_ORIGIN
			? await db.all<{ sha256: string; r2_key: string }>(
					`SELECT sha256, r2_key FROM media WHERE sha256 IN (${gifs.map(() => '?').join(',')})`,
					...gifs
				)
			: [];
	const origin = env.MEDIA_ORIGIN?.replace(/\/$/, '');
	const mask = masksSwears(me);
	return packed
		.filter((m) => !m.h?.includes(me.id))
		.map((m) => {
			const key = m.g ? media.find((x) => x.sha256 === m.g)?.r2_key : undefined;
			return {
				id: `arch-${conversationId}-${m.s}`,
				seq: m.s,
				senderId: m.u,
				mine: m.u === me.id,
				kind: m.k,
				text: m.d ? null : m.t && mask ? maskText(m.t) : m.t,
				deleted: !!m.d,
				edited: !!m.e,
				editable: false,
				replyTo: null,
				image:
					m.g && !m.d
						? {
								sha: m.g,
								alt: m.a ?? 'GIF',
								// Archives keep only GIFs (chat photos expire at 30 days, before packing).
								url: GIPHY_KEY.test(m.g)
									? giphyUrl(GIPHY_KEY.exec(m.g)![1]!)
									: key && origin
										? `${origin}/${key}`
										: null,
								gif: true
							}
						: null,
				expired: m.k === 'image' && !m.g && !m.d ? { alt: m.a ?? '' } : null,
				archived: true,
				link: null,
				reactions: [],
				version: 0,
				createdAt: m.c
			};
		});
}

/** A receiver who hasn't accepted sees only the request's first message (and the safety notice). */
function visibleLimit(c: ConversationRow & MemberRow, me: SessionUser) {
	// A request's receiver sees up to its first message (and the teen notice before it).
	return c.state !== 'active' && c.requester_id !== me.id
		? `AND seq <= ${Number(c.request_seq) + 1}`
		: '';
}

async function messagesById(env: Env, db: Db, me: SessionUser, c: ConversationRow, ids: string[]) {
	const rows = await db.all<MessageRow>(
		`SELECT * FROM dm_messages WHERE id IN (${ids.map(() => '?').join(',')}) AND conversation_id = ?`,
		...ids,
		c.id
	);
	return view(env, db, me, rows);
}

/** One page of messages, newest first from `before` (a seq), shown oldest first. */
export async function listMessages(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	before: number | null
) {
	const c = await loadMembership(db, me, conversationId);
	const rows = await db.all<MessageRow>(
		`SELECT * FROM dm_messages INDEXED BY dm_messages_seq
		  WHERE conversation_id = ? AND seq > ? ${before ? 'AND seq < ?' : ''} ${visibleLimit(c, me)}
		  ORDER BY seq DESC LIMIT ?`,
		c.id,
		c.cleared_seq,
		...(before ? [before] : []),
		DM_PAGE + 1
	);
	const more = rows.length > DM_PAGE;
	const page = rows.slice(0, DM_PAGE).reverse();
	let messages = await view(env, db, me, page);
	let olderCursor = more ? (page[0]?.seq ?? null) : null;
	if (!more) {
		// Past the live messages: older ones are in compressed archive blocks.
		const below = page[0]?.seq ?? before ?? null;
		const block = await archiveBefore(env, db, c.id, below, c.cleared_seq);
		if (block) {
			messages = [...(await archivedView(env, db, me, c.id, block.messages)), ...messages];
			olderCursor = block.fromSeq;
		}
	}
	return {
		conversation: await conversationView(env, db, me, c),
		messages,
		olderCursor
	};
}

/** At most this many chat images per fresh-link request (one screen of photos). */
export const DM_MEDIA_REFRESH_MAX = 25;

/**
 * Fresh signed links for chat photos whose links expired (an old chat left open, or scrolling
 * back). Only for a member of the conversation, and only for photos in messages that member can
 * still see there; anything else is left out, so the app keeps its "photo" text instead.
 */
export async function freshMediaLinks(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	shas: string[],
	now = Date.now()
): Promise<Record<string, string>> {
	const c = await loadMembership(db, me, conversationId);
	const want = [...new Set(shas.filter((s) => /^[a-f0-9]{64}$/.test(s)))].slice(
		0,
		DM_MEDIA_REFRESH_MAX
	);
	if (!want.length || !uploadsEnabled(env)) return {};
	const rows = await db.all<{ sha256: string; r2_key: string }>(
		`SELECT DISTINCT m.sha256, m.r2_key
		   FROM dm_messages d INDEXED BY dm_messages_media_sha JOIN media m ON m.sha256 = d.media_sha
		  WHERE d.media_sha IN (${want.map(() => '?').join(',')}) AND d.conversation_id = ?
		    AND d.deleted_at IS NULL AND d.seq > ? ${visibleLimit(c, me)}`,
		...want,
		c.id,
		c.cleared_seq
	);
	const out: Record<string, string> = {};
	for (const r of rows) {
		const url = await signedDmMediaUrl(env, r.r2_key, now);
		if (url) out[r.sha256] = url;
	}
	return out;
}

/** Everything that changed after `version`: new, edited, deleted or reacted-to messages. */
export async function changes(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	version: number
) {
	const c = await loadMembership(db, me, conversationId);
	const rows = await db.all<MessageRow>(
		`SELECT * FROM dm_messages INDEXED BY dm_messages_version
		  WHERE conversation_id = ? AND version > ? AND seq > ? ${visibleLimit(c, me)}
		  ORDER BY version LIMIT ?`,
		c.id,
		version,
		c.cleared_seq,
		DM_PAGE * 2 + 1
	);
	return {
		conversation: await conversationView(env, db, me, c),
		messages: await view(env, db, me, rows.slice(0, DM_PAGE * 2)),
		/** Too much changed: the client reloads the latest page instead. */
		reset: rows.length > DM_PAGE * 2
	};
}

async function conversationView(env: Env, db: Db, me: SessionUser, c: ConversationRow & MemberRow) {
	if (c.kind === 'group') return groupConversationView(env, db, me, c);
	const otherUser = otherId(c.pair_key, me.id);
	const [other, theirs, blocked, trusted] = await Promise.all([
		db.first<{
			id: string;
			handle: string;
			display_name: string;
			avatar_key: string | null;
			status: string;
			prefs: string;
		}>(
			'SELECT id, handle, display_name, avatar_key, status, prefs FROM users WHERE id = ?',
			otherUser
		),
		db.first<{ last_read_seq: number }>(
			'SELECT last_read_seq FROM dm_members WHERE conversation_id = ? AND user_id = ?',
			c.id,
			otherUser
		),
		db.first(
			'SELECT 1 FROM blocks WHERE (user_id = ? AND blocked_id = ?) OR (user_id = ? AND blocked_id = ?) LIMIT 1',
			me.id,
			otherUser,
			otherUser,
			me.id
		),
		c.trusted_id
			? db.first<{ status: string }>(
					'SELECT status FROM trusted_colleagues WHERE id = ?',
					c.trusted_id
				)
			: null
	]);
	let theirReceipts = true;
	try {
		theirReceipts =
			(JSON.parse(other?.prefs ?? '{}') as { dm?: { readReceipts?: boolean } }).dm?.readReceipts !==
			false;
	} catch {
		/* default on */
	}
	const trustedActive = trusted?.status === 'active';
	// Two under-18s keep chatting only while they follow each other (or are Trusted
	// colleagues): after an unfollow the chat shows as closed instead of failing every send (7·L8).
	const teenUnfollowed =
		c.teen === 'teen' &&
		c.state === 'active' &&
		!trustedActive &&
		!(await mutualFollow(db, me.id, otherUser));
	const closed =
		c.state === 'closed' ||
		(c.teen === 'mixed' && !trustedActive) ||
		teenUnfollowed ||
		other?.status !== 'active';
	return {
		id: c.id,
		state: c.state === 'declined' ? 'request' : c.state,
		waitingOnMe: c.state === 'request' && c.requester_id !== me.id,
		/** I declined this request earlier; I can still accept it. */
		declinedByMe: c.state === 'declined' && c.requester_id !== me.id,
		waitingOnThem: (c.state === 'request' || c.state === 'declined') && c.requester_id === me.id,
		teen: c.teen,
		trusted: !!c.trusted_id && trustedActive,
		blocked: !!blocked,
		closed,
		muted: !!c.muted,
		version: c.version,
		lastSeq: c.last_seq,
		allows: dmAllows(c.teen, uploadsEnabled(env), giphyEnabled(env)),
		// Read receipts show only when both people have them on.
		theirReadSeq:
			c.state === 'active' && readReceipts(me) && theirReceipts
				? (theirs?.last_read_seq ?? 0)
				: null,
		group: null as GroupInfo | null,
		other: other
			? {
					id: other.id,
					handle: other.handle,
					name: other.status === 'active' ? other.display_name : 'Cleed member'
				}
			: { id: otherUser, handle: null, name: 'Deleted account' }
	};
}
export type ConversationView = Awaited<ReturnType<typeof conversationView>>;

export type GroupInfo = {
	name: string;
	role: 'owner' | 'mod' | 'member';
	invited: boolean;
	access: 'community' | 'invite';
	community: { slug: string; name: string } | null;
	memberCount: number;
	/** Names for message senders (members past and present that appear in the chat). */
	people: Record<string, { name: string; handle: string | null }>;
};

/** A group chat's header data. Group chats have no read receipts. */
async function groupConversationView(
	env: Env,
	db: Db,
	me: SessionUser,
	c: ConversationRow & MemberRow
) {
	const [community, people] = await Promise.all([
		c.community_id
			? db.first<{ slug: string; name: string }>(
					'SELECT slug, name FROM communities WHERE id = ?',
					c.community_id
				)
			: null,
		db.all<{ id: string; handle: string; display_name: string; status: string }>(
			`SELECT u.id, u.handle, u.display_name, u.status FROM dm_members m INDEXED BY dm_members_conversation
			   JOIN users u ON u.id = m.user_id WHERE m.conversation_id = ? LIMIT 300`,
			c.id
		)
	]);
	const group: GroupInfo = {
		name: c.name ?? 'Group',
		role: c.role,
		invited: c.folder === 'requests',
		access: c.group_access ?? 'invite',
		community,
		memberCount: c.member_count,
		people: Object.fromEntries(
			people.map((p) => [
				p.id,
				{ name: p.status === 'active' ? p.display_name : 'Cleed member', handle: p.handle }
			])
		)
	};
	return {
		id: c.id,
		state: 'active' as 'active' | 'request' | 'closed',
		waitingOnMe: c.folder === 'requests',
		declinedByMe: false,
		waitingOnThem: false,
		teen: c.teen,
		trusted: false,
		blocked: false,
		closed: c.state === 'closed',
		muted: !!c.muted,
		version: c.version,
		lastSeq: c.last_seq,
		allows: dmAllows(c.teen, uploadsEnabled(env), giphyEnabled(env)),
		theirReadSeq: null as number | null,
		group: group as GroupInfo | null,
		other: { id: '', handle: null as string | null, name: group.name }
	};
}

export async function inbox(
	env: Env,
	db: Db,
	me: SessionUser,
	folder: 'inbox' | 'requests',
	cursor: string | null
) {
	const [at, id] = (cursor ?? '').split('_');
	const after = cursor && Number.isSafeInteger(Number(at)) && id ? { at: Number(at), id } : null;
	const rows = await db.all<{
		conversation_id: string;
		unread: number;
		last_message_at: number;
		muted: number;
		cleared_seq: number;
		state: string;
		requester_id: string | null;
		pair_key: string;
		teen: DmTeen;
		trusted_id: string | null;
		last_seq: number;
		request_seq: number;
		kind: 'direct' | 'group';
		name: string | null;
	}>(
		`SELECT m.conversation_id, m.unread, m.last_message_at, m.muted, m.cleared_seq,
		        c.state, c.requester_id, c.pair_key, c.teen, c.trusted_id, c.last_seq, c.request_seq, c.kind, c.name
		   FROM dm_members m INDEXED BY dm_members_folder JOIN dm_conversations c ON c.id = m.conversation_id
		  WHERE m.user_id = ? AND m.folder = ? ${after ? 'AND (m.last_message_at, m.conversation_id) < (?, ?)' : ''}
		  ORDER BY m.last_message_at DESC, m.conversation_id DESC LIMIT ?`,
		me.id,
		folder,
		...(after ? [after.at, after.id] : []),
		DM_PAGE + 1
	);
	const page = rows.slice(0, DM_PAGE);
	if (!page.length) return { items: [], nextCursor: null };
	const others = page.filter((r) => r.kind !== 'group').map((r) => otherId(r.pair_key, me.id));
	const [users, lasts] = await Promise.all([
		others.length
			? db.all<{ id: string; handle: string; display_name: string; status: string }>(
					`SELECT id, handle, display_name, status FROM users WHERE id IN (${others.map(() => '?').join(',')})`,
					...others
				)
			: [],
		db.all<MessageRow & { conversation_id: string }>(
			`SELECT m.*, m.conversation_id FROM dm_messages m INDEXED BY dm_messages_seq
			  WHERE ${page.map(() => '(m.conversation_id = ? AND m.seq = ?)').join(' OR ')}`,
			// A receiver of a request sees the request's own message as the preview.
			...page.flatMap((r) => [
				r.conversation_id,
				r.kind !== 'group' && r.state !== 'active' && r.requester_id !== me.id
					? Math.min(r.last_seq, r.request_seq + 1)
					: r.last_seq
			])
		)
	]);
	// A last message I deleted for myself isn't shown as the preview (7·L12).
	const hiddenLast = lasts.length
		? new Set(
				(
					await db.all<{ message_id: string }>(
						`SELECT message_id FROM dm_hidden WHERE user_id = ? AND message_id IN (${lasts.map(() => '?').join(',')})`,
						me.id,
						...lasts.map((l) => l.id)
					)
				).map((h) => h.message_id)
			)
		: new Set<string>();
	const mask = masksSwears(me);
	const items = [];
	for (const r of page) {
		const u = users.find((x) => x.id === otherId(r.pair_key, me.id));
		const last = lasts.find((l) => l.conversation_id === r.conversation_id);
		const lastText =
			!last || last.seq <= r.cleared_seq || hiddenLast.has(last.id)
				? null
				: last.deleted_at
					? 'Message deleted'
					: last.kind === 'image'
						? 'Photo'
						: await decryptOrNull(env, last.body_enc);
		const group = r.kind === 'group';
		items.push({
			id: r.conversation_id,
			name: group
				? (r.name ?? 'Group')
				: u?.status === 'active'
					? u.display_name
					: u
						? 'Cleed member'
						: 'Deleted account',
			handle: group ? null : (u?.handle ?? null),
			group,
			preview: lastText && mask ? maskText(lastText) : lastText,
			previewMine: last?.sender_id === me.id,
			unread: r.unread,
			muted: !!r.muted,
			waitingOnThem:
				!group && r.state !== 'active' && r.state !== 'closed' && r.requester_id === me.id,
			teen: r.teen,
			trusted: !!r.trusted_id,
			at: r.last_message_at
		});
	}
	const last = page[page.length - 1]!;
	return {
		items,
		nextCursor: rows.length > DM_PAGE ? `${last.last_message_at}_${last.conversation_id}` : null
	};
}

export async function unreadCounts(db: Db, me: SessionUser) {
	const rows = await db.all<{ folder: string; n: number }>(
		`SELECT folder, count(*) AS n FROM (SELECT folder FROM dm_members INDEXED BY dm_members_unread
		  WHERE user_id = ? AND unread > 0 LIMIT 200) GROUP BY folder`,
		me.id
	);
	return {
		chats: rows.find((r) => r.folder === 'inbox')?.n ?? 0,
		requests: rows.find((r) => r.folder === 'requests')?.n ?? 0
	};
}

/** For the profile "Message" button: an existing conversation, or whether a new one is allowed. */
export async function messageTarget(db: Db, me: SessionUser | null, other: Person) {
	if (!me) return null;
	const e = await eligibility(db, me, other);
	if (!e.ok) return null;
	const c = await db.first<{ id: string; state: string }>(
		'SELECT id, state FROM dm_conversations WHERE pair_key = ?',
		pairKey(me.id, other.id)
	);
	return { conversationId: c && c.state !== 'closed' ? c.id : null };
}

// ───────────────────────────── Reports ─────────────────────────────

/**
 * Files a report on a conversation. A copy of the reported messages and up to 10 before them
 * is kept with the report (still encrypted), so moderators can act even after a deletion.
 */
export async function fileReport(
	env: Env,
	db: Db,
	r: {
		conversationId: string;
		reporterId: string | null;
		reason: string;
		note: string | null;
		messageIds: string[];
		priority: 0 | 1;
		subjectId: string | null;
	},
	now = Date.now()
) {
	const target = `dm:${r.conversationId}`;
	const reported = r.messageIds.length
		? await db.all<MessageRow>(
				`SELECT * FROM dm_messages WHERE conversation_id = ? AND id IN (${r.messageIds.map(() => '?').join(',')}) LIMIT 5`,
				r.conversationId,
				...r.messageIds
			)
		: await db.all<MessageRow>(
				// The whole conversation: the other person's latest messages.
				`SELECT * FROM dm_messages INDEXED BY dm_messages_seq WHERE conversation_id = ? AND kind != 'system'
				  AND sender_id IS NOT ? ORDER BY seq DESC LIMIT 5`,
				r.conversationId,
				r.reporterId
			);
	const first = Math.min(...reported.map((m) => m.seq), Number.MAX_SAFE_INTEGER);
	const context = reported.length
		? await db.all<MessageRow>(
				`SELECT * FROM dm_messages INDEXED BY dm_messages_seq WHERE conversation_id = ? AND seq < ?
				  ORDER BY seq DESC LIMIT ?`,
				r.conversationId,
				first,
				DM_REPORT_CONTEXT
			)
		: [];
	const id = ulid(now);
	const statements = [
		env.DB.prepare(
			`INSERT INTO reports (id, reporter_id, target, reason, note, weight, priority, created_at)
			 VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
		).bind(id, r.reporterId, target, r.reason, r.note, r.priority, now),
		...[...reported.map((m) => [m, 1] as const), ...context.map((m) => [m, 0] as const)].map(
			([m, isReported]) =>
				env.DB.prepare(
					`INSERT OR IGNORE INTO dm_report_evidence (report_id, message_id, sender_id, body_enc, kind, reported, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?)`
				).bind(id, m.id, m.sender_id, m.body_enc, m.kind, isReported, m.created_at)
		)
	];
	await env.DB.batch(statements);
	await notifyModerators(env, { target, communityId: null, reporterId: r.reporterId ?? '' });
	return { id };
}

export async function reportConversation(
	env: Env,
	db: Db,
	me: SessionUser,
	conversationId: string,
	body: { reason?: unknown; note?: unknown; messageIds?: unknown },
	wait: Wait
) {
	const c = await loadMembership(db, me, conversationId);
	const reason = REPORT_REASONS.find((x) => x.id === body.reason);
	if (!reason || reason.id === 'community_rule' || reason.id === 'fake_role')
		throw errors.badRequest('Pick a reason.', 'reason_required');
	const ids = Array.isArray(body.messageIds)
		? body.messageIds.filter((x): x is string => typeof x === 'string').slice(0, 5)
		: [];
	const note = typeof body.note === 'string' ? body.note.trim().slice(0, 500) || null : null;
	const priority =
		me.ageBand === '14-17' || c.teen !== 'none' || URGENT_REASONS.has(reason.id) ? 1 : 0;
	const p = fileReport(env, db, {
		conversationId: c.id,
		reporterId: me.id,
		reason: reason.id,
		note,
		messageIds: ids,
		priority,
		subjectId: c.kind === 'group' ? null : otherId(c.pair_key, me.id)
	});
	wait(p.catch(() => {}));
	await p;
	return { ok: true };
}
