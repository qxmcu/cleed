// What the app shell needs about the signed-in member: unread count, joined communities, mod roles.
import type { Db } from './db.ts';
import type { SessionUser } from './auth/session.ts';
import type { ShellUser } from '../shared/view-types.ts';
import { avatarUrl } from './media/serve.ts';

const COLORS = ['terracotta', 'ochre', 'olive', 'dusty-blue', 'clay'] as const;

export async function loadShellUser(env: Env, db: Db, me: SessionUser): Promise<ShellUser> {
	const [unread, joined, mods, dm] = await Promise.all([
		db.first<{ c: number }>(
			'SELECT count(*) AS c FROM (SELECT 1 FROM notifications WHERE user_id = ? AND read_at IS NULL LIMIT 100)',
			me.id
		),
		db.all<{ slug: string; name: string; banner: string }>(
			`SELECT c.slug, c.name, c.banner FROM community_members m JOIN communities c ON c.id = m.community_id
			  WHERE m.user_id = ? AND c.archived = 0 LIMIT 20`,
			me.id
		),
		db.all<{ slug: string; name: string }>(
			`SELECT c.slug, c.name FROM community_mods m JOIN communities c ON c.id = m.community_id
			  WHERE m.user_id = ? LIMIT 10`,
			me.id
		),
		db.first<{ c: number }>(
			`SELECT count(*) AS c FROM (SELECT 1 FROM dm_members INDEXED BY dm_members_unread
			  WHERE user_id = ? AND unread > 0 AND folder != 'hidden' AND muted = 0 LIMIT 100)`,
			me.id
		)
	]);
	return {
		handle: me.handle,
		name: me.displayName,
		avatarUrl: avatarUrl(env, me.avatarKey),
		isAdmin: me.role === 'admin',
		modOf: mods,
		joined: joined.map((c) => {
			let color: (typeof COLORS)[number] = 'terracotta';
			try {
				const b = JSON.parse(c.banner) as { color?: string };
				if (b.color && (COLORS as readonly string[]).includes(b.color))
					color = b.color as typeof color;
			} catch {
				/* default colour */
			}
			return { slug: c.slug, name: c.name, color };
		}),
		unread: unread?.c ?? 0,
		dmUnread: dm?.c ?? 0
	};
}
