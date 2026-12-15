// Account deletion (build-spec › Settings › Delete account, Key user flow 12) and the wipe that a
// declined or expired teen sign-up shares (Teen path and consent).
//
// The wipe deletes posts and builds (with their comments and feedback, through the foreign keys),
// turns the member's comments on other posts into "[deleted]" stubs with the text and photo
// erased, queues the images only they uploaded for deletion from storage, and deletes the user
// row, which cascades to identities, sessions, interests, follows, notifications and the rest. Consent records and the moderation log have no foreign key
// and are kept for as long as the law requires. Provider fingerprints are only kept for bans, and
// those are written when the ban happens, not here.
import { sendEmail } from './email.ts';
import { releaseAccountMediaStatements } from './media/release.ts';
import { closeAccountStatements } from './moderation/close.ts';
import { departGroups } from './dm/groups.ts';
import { decrypt } from './crypto.ts';
import { RULES_REMINDER_MS } from '../shared/policy.ts';
import { ageBand, ageFromBirthYm, parseBirthYm } from '../shared/age.ts';

export const DELETION_GRACE_MS = 14 * 86_400_000;
/** How long a fresh provider sign-in unlocks export and delete on that session (checkpoint 16). */
export const REAUTH_MS = 10 * 60_000;
const OUTCOME_TTL_MS = 30 * 86_400_000;

export function wipeStatements(env: Env, userId: string): D1PreparedStatement[] {
	return [
		// First, while the rows still exist: close the reports and AI flags on everything removed.
		...closeAccountStatements(env.DB, userId),
		env.DB.prepare(
			`UPDATE comments SET status = 'deleted', body = '', body_masked = '', body_html = '',
			        body_html_masked = '', media = NULL, author_id = NULL
			  WHERE author_id = ?`
		).bind(userId),
		env.DB.prepare('DELETE FROM posts WHERE author_id = ?').bind(userId),
		// Images only this member uploaded are queued for deletion from storage (media/release.ts).
		...releaseAccountMediaStatements(env, userId),
		env.DB.prepare('UPDATE media SET uploader_id = NULL WHERE uploader_id = ?').bind(userId),
		env.DB.prepare('DELETE FROM media_uploads WHERE user_id = ?').bind(userId),
		env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId)
	];
}

/** Deletes a teen account whose parent declined or never answered. */
export async function deleteUnapprovedTeen(
	env: Env,
	userId: string,
	outcome: 'declined' | 'expired',
	now = Date.now()
) {
	// Group chats they own pass to someone else before the account goes (7·M8).
	await departGroups(env, userId);
	await env.DB.batch([
		// Remember the outcome per session (no personal data) so the teen is told on their next visit.
		env.DB.prepare(
			`INSERT OR REPLACE INTO consent_outcomes (session_hash, outcome, expires_at)
			 SELECT id, ?, ? FROM sessions WHERE user_id = ?`
		).bind(outcome, now + OUTCOME_TTL_MS, userId),
		...wipeStatements(env, userId)
	]);
}

export async function consentOutcome(env: Env, sessionHash: string, now = Date.now()) {
	return env.DB.prepare(
		'SELECT outcome FROM consent_outcomes WHERE session_hash = ? AND expires_at > ?'
	)
		.bind(sessionHash, now)
		.first<'declined' | 'expired'>('outcome');
}

/** The member's own email from their first linked identity with one, or null. */
export async function memberEmail(env: Env, userId: string): Promise<string | null> {
	const row = await env.DB.prepare(
		`SELECT email_enc FROM identities WHERE user_id = ? AND email_enc IS NOT NULL
		  ORDER BY linked_at LIMIT 1`
	)
		.bind(userId)
		.first<{ email_enc: string }>();
	return row ? decrypt(row.email_enc, env.DATA_KEY).catch(() => null) : null;
}

export async function emailMember(
	env: Env,
	userId: string,
	template:
		'deletion_scheduled' | 'deletion_done' | 'export_ready' | 'rules_reminder' | 'terms_changed',
	subject: string,
	body: string
) {
	const to = await memberEmail(env, userId);
	if (to)
		await sendEmail(env, {
			to,
			template,
			subject,
			body,
			userId: template === 'deletion_done' ? null : userId
		});
}

/** Daily job: wipes accounts whose 14-day grace period has ended. At most 20 per run. */
export async function wipeDueAccounts(env: Env, now = Date.now()) {
	const due = await env.DB.prepare(
		`SELECT id FROM users INDEXED BY users_deleting
		  WHERE status = 'deleting' AND deletion_requested_at <= ? LIMIT 20`
	)
		.bind(now - DELETION_GRACE_MS)
		.all<{ id: string }>();
	let wiped = 0;
	for (const { id } of due.results) {
		const to = await memberEmail(env, id);
		await departGroups(env, id);
		await env.DB.batch(wipeStatements(env, id));
		if (to)
			await sendEmail(env, {
				to,
				template: 'deletion_done',
				subject: 'Your Cleed account was deleted',
				body: 'Your Cleed account and its posts are now deleted. Thanks for building with us.',
				userId: null
			});
		wiped++;
	}
	return { wiped };
}

/**
 * Daily job: members who haven't visited for 90 days and haven't had the rules reminder in 90
 * days get it by email (visitors see the in-site banner instead). At most 50 per run.
 */
export async function remindInactive(env: Env, now = Date.now()) {
	const due = await env.DB.prepare(
		`SELECT u.id FROM users u INDEXED BY users_rules_reminded
		  WHERE u.rules_reminded_at < ? AND u.status = 'active'
		    AND NOT EXISTS (SELECT 1 FROM sessions s WHERE s.user_id = u.id AND s.last_seen > ?)
		  ORDER BY u.rules_reminded_at LIMIT 50`
	)
		.bind(now - RULES_REMINDER_MS, now - RULES_REMINDER_MS)
		.all<{ id: string }>();
	let failed = 0;
	for (const { id } of due.results) {
		// One undeliverable address is logged and skipped; it still counts as reminded so the same
		// member doesn't fail every day.
		try {
			await emailMember(
				env,
				id,
				'rules_reminder',
				'A reminder of the Cleed rules',
				`Every few months Cleed reminds members of its rules and what happens when they are broken.\n\nCommunity Guidelines: ${env.PUBLIC_ORIGIN}/legal/guidelines\nHow moderation works: ${env.PUBLIC_ORIGIN}/legal/moderation\n\nBreaking the rules can lead to a warning, a mute, a suspension or a ban. Every decision can be appealed.`
			);
		} catch (err) {
			failed++;
			console.error(
				JSON.stringify({ level: 'warn', job: 'rules_reminder', user: id, message: String(err) })
			);
		}
		await env.DB.prepare('UPDATE users SET rules_reminded_at = ? WHERE id = ?').bind(now, id).run();
	}
	return { reminded: due.results.length - failed, reminderFailures: failed };
}

/**
 * Members who turned 18 move to the 18+ band (spec QA: "the age band updates on the next
 * sign-in after their birthday"). With a user id it checks that member (sign-in); without, it
 * sweeps under-18 accounts in pages of 200 (daily-reset).
 */
export async function promoteAdults(env: Env, userId?: string, now = Date.now()) {
	const rows = await env.DB.prepare(
		userId
			? "SELECT id, birth_ym FROM users WHERE id = ? AND age_band = '14-17' AND birth_ym IS NOT NULL"
			: "SELECT id, birth_ym FROM users INDEXED BY users_teen_birth WHERE age_band = '14-17' AND birth_ym IS NOT NULL ORDER BY birth_ym LIMIT 200"
	)
		.bind(...(userId ? [userId] : []))
		.all<{ id: string; birth_ym: string }>();
	const adults = rows.results.filter((r) => {
		const ym = parseBirthYm(r.birth_ym);
		return ym && ageBand(ageFromBirthYm(ym, now)) === '18+';
	});
	if (adults.length)
		await env.DB.batch(
			adults.map((r) =>
				env.DB.prepare(
					"UPDATE users SET age_band = '18+', updated_at = ? WHERE id = ? AND age_band = '14-17'"
				).bind(now, r.id)
			)
		);
	// Teen group chats are for under-18s only (7·L10). A few at a time here; anyone left over
	// can no longer send in them (dm/service.ts sendable) and can leave.
	for (const r of adults.slice(0, 5)) await departGroups(env, r.id, { teenOnly: true });
	return adults.length;
}
