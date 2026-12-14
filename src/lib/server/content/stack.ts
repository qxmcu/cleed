// /stack/:tag (build-spec › Routes, "Builds using a tool"): builds whose stack lists the tag,
// newest first, 25 per page with a keyset cursor on (created_at, post_id). Reads the
// build_stack index (migration 0017), with the same "visible to viewer" rule as profiles.
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';
import { masksSwears } from '../permissions.ts';
import { BUILD_COLS, buildCard, type BuildRow } from './profile.ts';
import { visiblePostSql } from './visibility.ts';

const PAGE = 25;
/** Same rule the editor applies to stack tags (posts.ts). */
export const STACK_TAG = /^[a-z0-9+#.\- ]{1,30}$/;

/** A route param (already URL-decoded) as a stack tag, or null when it can't be one. */
export function normaliseTag(raw: string): string | null {
	const t = raw.trim().toLowerCase();
	return STACK_TAG.test(t) ? t : null;
}

export async function stackBuilds(
	db: Db,
	me: SessionUser | null,
	tag: string,
	cursor: string | null
) {
	const m = cursor && /^(\d{1,15})\.([0-9A-Z]{26})$/.exec(cursor);
	const vis = visiblePostSql(me);
	const rows = await db.all<BuildRow & { handle: string; display_name: string; at: number }>(
		`SELECT ${BUILD_COLS}, s.created_at AS at, u.handle, u.display_name
		   FROM build_stack s INDEXED BY build_stack_tag_created
		   JOIN posts p ON p.id = s.post_id JOIN builds b ON b.post_id = s.post_id
		   JOIN users u ON u.id = p.author_id
		  WHERE s.tag = ? AND p.is_mature = 0 AND ${vis.sql} AND u.status IN ('active', 'cooloff')
		    ${m ? 'AND (s.created_at, s.post_id) < (?, ?)' : ''}
		  ORDER BY s.created_at DESC, s.post_id DESC LIMIT ?`,
		tag,
		...vis.params,
		...(m ? [Number(m[1]), m[2]] : []),
		PAGE + 1
	);
	const mask = masksSwears(me);
	const page = rows.slice(0, PAGE);
	const last = page.at(-1);
	return {
		tag,
		items: page.map((r) => buildCard(r, r, mask)),
		nextCursor: rows.length > PAGE && last ? `${last.at}.${last.id}` : null
	};
}
