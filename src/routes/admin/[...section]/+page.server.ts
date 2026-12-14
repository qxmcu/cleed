import { env, waitUntil } from 'cloudflare:workers';
import { error, fail, redirect } from '@sveltejs/kit';
import { Db } from '#lib/server/db.ts';
import { ApiError } from '#lib/server/errors.ts';
import {
	changeGrievance,
	changeUser,
	communityChange,
	controls,
	dashboard,
	grievances,
	saveControl,
	saveSource
} from '#lib/server/moderation/admin.ts';
import {
	confirmTrackA,
	moderate,
	requireAdmin,
	resolveAppeal
} from '#lib/server/moderation/cases.ts';
import { userDetail } from '#lib/server/moderation/queries.ts';
import type { Actions, PageServerLoad } from './$types';

type RecordRow = Record<string, string | number | null>;

export const load: PageServerLoad = async ({ locals, params, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	requireAdmin(locals.me);
	const db = new Db(env.DB, env.APP_ENV === 'development');
	const [section, id, ...rest] = (params.section ?? '').split('/');
	if (rest.length) error(404, { code: 'not_found', message: 'This page wandered off.' });
	try {
		switch (section) {
			case '':
				return { screen: 'dashboard' as const, data: await dashboard(env, db) };
			case 'items':
				// The queue item view now lives inside the triage queue.
				if (!id) error(404, { code: 'not_found', message: 'This page wandered off.' });
				redirect(303, '/admin/queue?item=' + encodeURIComponent(id));
				break;
			case 'users': {
				const query = (url.searchParams.get('q') ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
				const after = url.searchParams.get('after') ?? '';
				const users = await db.all<RecordRow>(
					`SELECT id, handle, display_name, status, role, is_founder FROM users
					 WHERE handle > ? AND handle >= ? AND handle < ? ORDER BY handle LIMIT 26`,
					after,
					query,
					query ? query + '~' : '~'
				);
				return {
					screen: 'users' as const,
					data: {
						query,
						users: users.slice(0, 25),
						next: users.length > 25 ? String(users[24]?.handle ?? '') : '',
						selected: id ? await userDetail(db, id) : null
					}
				};
			}
			case 'communities': {
				const items = await db.all<RecordRow>(
					'SELECT id, slug, name, member_count, archived FROM communities WHERE slug > ? ORDER BY slug LIMIT 26',
					url.searchParams.get('after') ?? ''
				);
				return {
					screen: 'communities' as const,
					data: {
						items: items.slice(0, 25),
						next: items.length > 25 ? String(items[24]?.slug ?? '') : ''
					}
				};
			}
			case 'news-sources': {
				const items = await db.all<RecordRow>(
					`SELECT id, name, url, tier, licence, topic, enabled, last_fetch_status
					 FROM news_sources WHERE id > ? ORDER BY id LIMIT 26`,
					url.searchParams.get('after') ?? ''
				);
				return {
					screen: 'news' as const,
					data: {
						items: items.slice(0, 25),
						next: items.length > 25 ? String(items[24]?.id ?? '') : ''
					}
				};
			}
			case 'grievances':
				return {
					screen: 'grievances' as const,
					data: await grievances(db, Number(url.searchParams.get('after')))
				};
			case 'controls':
				return { screen: 'controls' as const, data: await controls(db) };
			default:
				error(404, { code: 'not_found', message: 'This page wandered off.' });
		}
	} catch (problem) {
		if (problem instanceof ApiError && problem.status === 404)
			error(404, { code: 'not_found', message: 'This page wandered off.' });
		throw problem;
	}
};

export const actions: Actions = {
	default: async ({ locals, request }) => {
		const actor = requireAdmin(locals.me);
		const input = Object.fromEntries(await request.formData());
		const wait = (job: Promise<unknown>) => waitUntil(job.catch(() => undefined));
		try {
			switch (input.form) {
				case 'moderate':
					await moderate(env, actor, { ...input, remove: input.remove === 'on' }, wait);
					break;
				case 'confirm':
					await confirmTrackA(env, actor, String(input.id), input.reason);
					break;
				case 'resolve':
					await resolveAppeal(env, actor, input, wait);
					break;
				case 'user':
					await changeUser(env, actor, String(input.id), input);
					break;
				case 'community':
					await communityChange(env, actor, String(input.id), input);
					break;
				case 'source':
					await saveSource(env, actor, { ...input, enabled: input.enabled === 'on' });
					break;
				case 'grievance':
					await changeGrievance(env, actor, String(input.id), input);
					break;
				case 'control': {
					const raw = String(input.value);
					let value: unknown = raw;
					if (
						['viral_mode', 'signup_paused', 'thresholds', 'feature_flags'].includes(
							String(input.key)
						)
					) {
						try {
							value = JSON.parse(raw);
						} catch {
							return fail(400, { message: 'Enter a valid setting value.' });
						}
					} else if (['blocked_hosts', 'swear_words', 'slur_words'].includes(String(input.key))) {
						value = raw
							.split(/\r?\n/)
							.map((s) => s.trim())
							.filter(Boolean);
					} else if (input.key === 'rubric' && !raw.trim()) value = null;
					await saveControl(env, actor, { ...input, value });
					break;
				}
				default:
					return fail(400, { message: 'Choose an action.' });
			}
			return { message: 'Saved.' };
		} catch (problem) {
			if (problem instanceof ApiError && problem.status < 500)
				return fail(problem.status, { message: problem.message });
			throw problem;
		}
	}
};
