// Message retention (Privacy Notice › Direct messages): a message is deleted 30 days after both
// people delete it (for both, or by deleting the conversation), or close their accounts.
// Copies kept with a report follow the reports' own legal retention instead.
import { DM_RETENTION_MS } from '../../shared/dm.ts';

const BATCH = 500;
const REPORT_COPY_MS = 180 * 86_400_000;

export async function pruneDms(env: Env, now = Date.now()) {
	const cutoff = now - DM_RETENTION_MS;
	const res = await env.DB.batch([
		// Deleted for both.
		env.DB.prepare(
			`DELETE FROM dm_messages WHERE id IN (
			   SELECT id FROM dm_messages INDEXED BY dm_messages_deleted WHERE deleted_at < ? LIMIT ${BATCH})`
		).bind(cutoff),
		// Conversations where every remaining member deleted the conversation 30+ days ago
		// (a closed account's member row is already gone): everything up to the earliest clear.
		env.DB.prepare(
			`DELETE FROM dm_messages WHERE id IN (
			   SELECT m.id FROM dm_members k INDEXED BY dm_members_cleared
			     JOIN dm_messages m ON m.conversation_id = k.conversation_id
			    WHERE k.cleared_at < ?1
			      AND NOT EXISTS (SELECT 1 FROM dm_members o WHERE o.conversation_id = k.conversation_id
			                       AND o.user_id != k.user_id AND (o.cleared_at IS NULL OR o.cleared_at >= ?1 OR o.cleared_seq < m.seq))
			      AND m.seq <= k.cleared_seq
			    LIMIT ${BATCH})`
		).bind(cutoff),
		// Archived blocks (messages older than 90 days, packed) follow the same rule: a block goes
		// once every remaining member cleared past its last message 30+ days ago (7·L3).
		env.DB.prepare(
			`DELETE FROM dm_archives WHERE (conversation_id, to_seq) IN (
			   SELECT a.conversation_id, a.to_seq FROM dm_members k INDEXED BY dm_members_cleared
			     JOIN dm_archives a ON a.conversation_id = k.conversation_id
			    WHERE k.cleared_at < ?1 AND a.to_seq <= k.cleared_seq
			      AND NOT EXISTS (SELECT 1 FROM dm_members o WHERE o.conversation_id = k.conversation_id
			                       AND o.user_id != k.user_id AND (o.cleared_at IS NULL OR o.cleared_at >= ?1 OR o.cleared_seq < a.to_seq))
			    LIMIT 50)`
		).bind(cutoff),
		// Conversations nobody is in any more (their archived blocks go with them).
		env.DB.prepare(
			`DELETE FROM dm_conversations WHERE id IN (
			   SELECT c.id FROM dm_conversations c WHERE NOT EXISTS (SELECT 1 FROM dm_members m WHERE m.conversation_id = c.id)
			   LIMIT ${BATCH})`
		),
		// Copies kept with closed reports: 180 days, like other moderation records.
		env.DB.prepare(
			`DELETE FROM dm_report_evidence WHERE report_id IN (
			   SELECT id FROM reports INDEXED BY reports_status_created
			    WHERE status IN ('actioned', 'dismissed') AND created_at < ? AND target LIKE 'dm:%' LIMIT ${BATCH})`
		).bind(now - REPORT_COPY_MS),
		env.DB.prepare('DELETE FROM trusted_invites WHERE expires_at < ?').bind(cutoff),
		env.DB.prepare('DELETE FROM trusted_parent_links WHERE expires_at < ?').bind(now)
	]);
	return { dmPruned: res.map((r) => r.meta.changes ?? 0) };
}
