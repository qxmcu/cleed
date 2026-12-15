// Extra data for the build page (build-spec › Build page): the feedback panel, the top reviews,
// the hub's devlog timeline, posts that link this build, and what the viewer may do.
import { env } from 'cloudflare:workers';
import { Db } from './db.ts';
import { feedbackSummary, listFeedback, myFeedback } from './content/feedback.ts';
import { hubTimeline } from './content/hubs.ts';
import { postUrl } from './content/posts.ts';
import { maskText } from './content/swears.ts';
import { masksSwears } from './permissions.ts';
import { visiblePostSql } from './content/visibility.ts';
import { uploadsEnabled } from './media/store.ts';
import type { SessionUser } from './auth/session.ts';

export function mediaUrl(key: string | null): string | null {
	if (!key || !uploadsEnabled(env) || !env.MEDIA_ORIGIN) return null;
	return `${env.MEDIA_ORIGIN.replace(/\/$/, '')}/${key}`;
}

export async function loadBuildExtras(
	me: SessionUser | null,
	b: {
		id: string;
		authorId: string;
		hubId: string | null;
		collaborator: boolean;
		coverKey: string | null;
	}
) {
	const db = new Db(env.DB);
	const vis = visiblePostSql(me);
	const [summary, top, mine, hub, mentions, credits] = await Promise.all([
		feedbackSummary(db, me, b.id, b.authorId),
		listFeedback(db, me, b.id, { sort: 'helpful', rating: null, cursor: null }),
		myFeedback(db, me, b.id),
		b.hubId ? hubTimeline(db, me, b.hubId, { cursor: null, types: ['devlog'], limit: 10 }) : null,
		db.all<{
			id: string;
			type: string;
			slug: string;
			title: string | null;
			body: string;
			display_name: string | null;
		}>(
			`SELECT p.id, p.type, p.slug, p.title, p.body, u.display_name
			   FROM build_mentions m JOIN posts p ON p.id = m.post_id LEFT JOIN users u ON u.id = p.author_id
			  WHERE m.build_id = ? AND p.is_mature = 0 AND ${vis.sql} ORDER BY m.created_at DESC LIMIT 10`,
			b.id,
			...vis.params
		),
		me && me.id === b.authorId
			? db.first<{ queue_credits: number }>('SELECT queue_credits FROM users WHERE id = ?', me.id)
			: null
	]);
	const mask = masksSwears(me);
	const own = !!me && me.id === b.authorId;
	return {
		summary,
		topFeedback: top.items.slice(0, 3),
		moreFeedback: top.items.length > 3 || !!top.nextCursor,
		myFeedbackId: mine?.id ?? null,
		canReview: !!me && me.status === 'active' && !own && !b.collaborator,
		hubDevlogs: hub?.items ?? [],
		mentions: mentions.map((m) => {
			const t =
				m.title ??
				m.body
					.replace(/[#>*_`[\]()!-]/g, '')
					.trim()
					.slice(0, 90);
			return {
				id: m.id,
				url: postUrl(m),
				title: mask ? maskText(t) : t,
				authorName: m.display_name ?? '[deleted]'
			};
		}),
		queueCredits: credits?.queue_credits ?? 0,
		coverUrl: mediaUrl(b.coverKey),
		uploadsEnabled: uploadsEnabled(env)
	};
}
