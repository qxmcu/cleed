// One "visible to this viewer" rule for posts read outside their own page (bookmarks, search,
// profiles, hubs, Ship Friday, mentions): live, not hidden by a community's mods (unless it was
// also posted to the main feed, or it's the viewer's own), Mature only for adults who opted in,
// and private-community posts only for members and mods who aren't banned there.
import type { SessionUser } from '../auth/session.ts';
import { canSeeMature } from '../permissions.ts';

export type SqlPart = { sql: string; params: unknown[] };

export function visiblePostSql(me: SessionUser | null, alias = 'p', now = Date.now()): SqlPart {
	const a = alias;
	const viewer = me?.id ?? '';
	const parts = [`${a}.status = 'live'`];
	const params: unknown[] = [];
	parts.push(`(${a}.community_hidden = 0 OR ${a}.also_main = 1 OR ${a}.author_id = ?)`);
	params.push(viewer);
	if (!canSeeMature(me)) parts.push(`${a}.is_mature = 0`);
	if (me?.role !== 'admin') {
		parts.push(`(${a}.community_id IS NULL OR NOT EXISTS (
			SELECT 1 FROM communities vc WHERE vc.id = ${a}.community_id AND vc.visibility = 'private'
			   AND NOT EXISTS (SELECT 1 FROM community_mods vm WHERE vm.community_id = vc.id AND vm.user_id = ?)
			   AND NOT EXISTS (SELECT 1 FROM community_members vmb WHERE vmb.community_id = vc.id AND vmb.user_id = ?
			         AND NOT EXISTS (SELECT 1 FROM community_bans vb WHERE vb.community_id = vc.id AND vb.user_id = ?
			                           AND (vb.expires_at IS NULL OR vb.expires_at > ?)))))`);
		params.push(viewer, viewer, viewer, now);
	}
	return { sql: parts.join(' AND '), params };
}
