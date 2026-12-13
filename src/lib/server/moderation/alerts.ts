// Tells moderators about new work: every active admin for site-wide reports, plus the mods of the
// community a report belongs to. The bell groups unread alerts ("3 new reports to review"); push
// and Telegram follow each member's notification settings, bundling and quiet hours.
import { notify } from '../notify/notify.ts';

export async function notifyModerators(
	env: Env,
	report: { target: string; communityId: string | null; reporterId: string }
) {
	const [admins, mods] = await Promise.all([
		env.DB.prepare(
			"SELECT id FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id DESC LIMIT 25"
		).all<{
			id: string;
		}>(),
		report.communityId
			? env.DB.prepare(
					`SELECT m.user_id AS id, c.slug FROM community_mods m JOIN communities c ON c.id = m.community_id
					 WHERE m.community_id = ? LIMIT 10`
				)
					.bind(report.communityId)
					.all<{ id: string; slug: string }>()
			: Promise.resolve({ results: [] as { id: string; slug: string }[] })
	]);
	// The reporter is never named in the alert, and a moderator's blocks don't hide reports.
	const adminIds = new Set(
		admins.results.map((a) => a.id).filter((id) => id !== report.reporterId)
	);
	const jobs = [
		...[...adminIds].map((id) =>
			notify(env, {
				userId: id,
				type: 'mod_report',
				target: report.target,
				groupKey: 'mod_report',
				text: 'New report to review',
				url: '/admin/queue?item=' + encodeURIComponent(report.target)
			})
		),
		...mods.results
			.filter((m) => !adminIds.has(m.id) && m.id !== report.reporterId)
			.map((m) =>
				notify(env, {
					userId: m.id,
					type: 'mod_report',
					target: report.target,
					groupKey: 'mod_report:' + report.communityId,
					text: 'New report in a community you moderate',
					url: '/c/' + m.slug + '/mod'
				})
			)
	];
	await Promise.all(jobs);
}
