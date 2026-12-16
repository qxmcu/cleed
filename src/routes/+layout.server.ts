import { env } from 'cloudflare:workers';
import { Db } from '#lib/server/db.ts';
import { legalDoc } from '#lib/server/legal.ts';
import { compareVersions, POLICY, policyOutdated, RULES_REMINDER_MS } from '#lib/shared/policy.ts';
import { gifsOnTap, type SessionUser } from '#lib/server/auth/session.ts';
import { NAV_COOKIE, NAV_COMMUNITIES_COOKIE } from '#lib/shared/nav-prefs.ts';

/** Checkpoint 15: what changed in each outdated policy, from its changelog (3–5 bullets). */
function policyUpdate(me: SessionUser) {
	if (!policyOutdated(me)) return null;
	const pages = (['terms', 'privacy_core'] as const).flatMap((key) => {
		const accepted = key === 'terms' ? me.termsVersion : me.privacyVersion;
		if (accepted === null || compareVersions(accepted, POLICY[key].required) >= 0) return [];
		const doc = legalDoc(POLICY[key].page);
		if (!doc) return [];
		const changes = doc.changelog
			.filter((c) => compareVersions(c.version, accepted) > 0)
			.slice(0, 5)
			.map((c) => c.text);
		return [{ slug: doc.slug, title: doc.title, version: doc.version, changes }];
	});
	return pages.length ? { pages } : null;
}
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, depends, url, cookies }) => {
	// The chat badge and bell count live in this load. Reading the path makes it rerun on each
	// navigation, and 'app:shell' lets pages refresh it right after reading a chat or the bell.
	depends('app:shell');
	void url.pathname;
	const db = new Db(env.DB);
	const cooloffUntil =
		locals.me?.status === 'cooloff' && (locals.me.cooloffUntil ?? 0) > Date.now()
			? locals.me.cooloffUntil
			: null;
	const [controls, decision] = locals.appeal
		? [[], null]
		: await Promise.all([
				db.all<{ key: string; value: string }>(
					"SELECT key, value FROM moderation_controls WHERE key IN ('viral_mode', 'announcement')"
				),
				cooloffUntil && locals.me
					? db.first<{ id: string }>(
							`SELECT c.id FROM moderation_cases c JOIN moderation_actions a ON a.id = c.id
			 WHERE c.user_id = ? AND a.action IN ('mute_24h', 'suspend_7d')
			 AND (a.appeal_status IS NULL OR a.appeal_status != 'overturned') ORDER BY c.id DESC LIMIT 1`,
							locals.me.id
						)
					: null
			]);
	const announcement = controls.find(({ key }) => key === 'announcement');
	return {
		csrfToken: locals.csrfToken,
		theme: locals.theme,
		// Sidebar layout remembered on this device (set in the browser, read here so there's no jump).
		nav: {
			collapsed: cookies.get(NAV_COOKIE) === 'collapsed',
			expanded: cookies.get(NAV_COOKIE) === 'expanded',
			communitiesClosed: cookies.get(NAV_COMMUNITIES_COOKIE) === 'closed'
		},
		user: locals.user,
		appealOnly: !!locals.appeal,
		cooloffUntil,
		caseId: decision?.id ?? null,
		teenPending: locals.me?.status === 'awaiting_parent',
		consentOutcome: locals.consentOutcome,
		policyUpdate: locals.me && !locals.appeal ? policyUpdate(locals.me) : null,
		rulesReminder:
			!!locals.me &&
			locals.me.status === 'active' &&
			Date.now() - (locals.me.rulesRemindedAt ?? locals.me.createdAt) > RULES_REMINDER_MS,
		gifsOnTap: gifsOnTap(locals.me),
		origin: env.PUBLIC_ORIGIN,
		viral: controls.some(({ key, value }) => key === 'viral_mode' && value === 'true'),
		announcement: announcement ? (JSON.parse(announcement.value) as string) : null
	};
};
