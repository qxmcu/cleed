// Shared loader for /news and /news/for-you (build-spec › Screens › News).
import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { listNews, type NewsPage } from '#lib/server/news/feed.ts';
import { NEWS_TABS, type NewsTab } from '#lib/shared/news.ts';
import type { SessionUser } from '#lib/server/auth/session.ts';

export async function loadNews(me: SessionUser | null, url: URL, forYou: boolean) {
	const asked = url.searchParams.get('tab');
	let tab: NewsTab = forYou
		? 'for-you'
		: asked && (NEWS_TABS as readonly string[]).includes(asked)
			? (asked as NewsTab)
			: me
				? 'for-you'
				: 'latest';
	if (tab === 'for-you' && !me) {
		if (forYou) redirect(303, `/signin?next=${encodeURIComponent(url.pathname + url.search)}`);
		tab = 'latest';
	}
	const topic = url.searchParams.get('topic') ?? '';
	let page: NewsPage | null = null;
	let failed = false;
	try {
		page = await listNews(new Db(env.DB, env.APP_ENV === 'development'), me, {
			tab,
			topic,
			cursor: null
		});
	} catch (e) {
		console.error(JSON.stringify({ level: 'error', event: 'news_failed', message: String(e) }));
		failed = true;
	}
	return {
		tab,
		topic: page?.topic ?? '',
		page,
		failed,
		signedIn: !!me,
		learn: !!me && me.ageBand === '18+' && !!me.prefs.personalise
	};
}
