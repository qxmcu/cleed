// Settings › Profile (build-spec › Screens: settings): profile fields, customisation and the
// career sections with LinkedIn import.
import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { loadCareer, verificationAvailable } from '#lib/server/content/career.ts';
import { avatarUrl } from '#lib/server/media/serve.ts';
import { uploadsEnabled } from '#lib/server/media/store.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const me = locals.me!;
	const db = new Db(env.DB);
	const [u, career, builds] = await Promise.all([
		db.first<{
			display_name: string;
			handle: string;
			one_liner: string | null;
			bio: string | null;
			city: string | null;
			links: string;
			open_to: string;
			handle_changed_at: number | null;
			avatar_key: string | null;
		}>(
			'SELECT display_name, handle, one_liner, bio, city, links, open_to, handle_changed_at, avatar_key FROM users WHERE id = ?',
			me.id
		),
		loadCareer(db, me, { id: me.id, prefs: me.prefs as Record<string, unknown> }),
		db.all<{ id: string; name: string }>(
			`SELECT p.id, b.name FROM posts p INDEXED BY posts_author_created JOIN builds b ON b.post_id = p.id
			  WHERE p.author_id = ? AND p.type = 'build' AND p.status = 'live' ORDER BY p.created_at DESC LIMIT 50`,
			me.id
		)
	]);
	const json = <T>(s: string | undefined, d: T): T => {
		try {
			return s ? (JSON.parse(s) as T) : d;
		} catch {
			return d;
		}
	};
	return {
		profile: {
			displayName: u?.display_name ?? '',
			handle: u?.handle ?? me.handle,
			oneLiner: u?.one_liner ?? '',
			bio: u?.bio ?? '',
			city: u?.city ?? '',
			links: json<{ kind: string; url: string }[]>(u?.links, []),
			openTo: json<string[]>(u?.open_to, []),
			handleChangedAt: u?.handle_changed_at ?? null,
			avatarUrl: avatarUrl(env, u?.avatar_key)
		},
		uploads: uploadsEnabled(env),
		career,
		builds,
		teen: me.ageBand === '14-17',
		canVerify: verificationAvailable(env)
	};
};
