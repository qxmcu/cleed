// Grievance and copyright notices (build-spec › Legal checkpoints 13 and 14, Takedown deadlines,
// Emergency takedown runbook). Anyone can file, signed in or not. Each row gets the legal
// deadline for its kind, admins are alerted at once by bell, push and Telegram (quiet hours
// ignored), and the alert repeats every 15 minutes until someone acknowledges it.
import { ApiError, errors } from '../errors.ts';
import { encrypt } from '../crypto.ts';
import { ulid } from '../../shared/ulid.ts';
import { notify } from '../notify/notify.ts';

const HOUR = 3_600_000;
export const ESCALATE_EVERY_MS = 15 * 60_000;
export const ACK_MS = 24 * HOUR;

/** Removal or resolution deadline per kind, from the takedown table. */
export const DEADLINES = {
	general: 7 * 24 * HOUR,
	prohibited_content: 36 * HOUR,
	intimate_or_impersonation: 2 * HOUR,
	court_or_government: 3 * HOUR,
	information_request: 72 * HOUR,
	copyright: 36 * HOUR,
	cert_in_incident: 6 * HOUR
} as const;
export type GrievanceKind = keyof typeof DEADLINES;

/** Kinds the public grievance form offers (copyright has its own form). */
export const FORM_KINDS = [
	'general',
	'prohibited_content',
	'intimate_or_impersonation',
	'court_or_government',
	'information_request'
] as const satisfies readonly GrievanceKind[];

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function field(v: unknown, label: string, max: number, min = 1) {
	const s = typeof v === 'string' ? v.trim() : '';
	if (s.length < min)
		throw errors.badRequest(`Add ${label}.`, 'missing_' + label.replace(/\W+/g, '_'));
	if (s.length > max) throw errors.badRequest(`Keep ${label} under ${max} characters.`, 'too_long');
	return s;
}

function httpsUrl(v: unknown, label: string) {
	const s = field(v, label, 500);
	try {
		const u = new URL(s);
		if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
	} catch {
		/* fall through */
	}
	throw errors.badRequest(`Add ${label} as a full link starting with https://.`, 'bad_url');
}

export async function alertAdmins(
	env: Env,
	g: { id: string; kind: GrievanceKind; repeat?: number }
) {
	const admins = await env.DB.prepare(
		"SELECT id FROM users WHERE role = 'admin' AND status = 'active' ORDER BY id DESC LIMIT 25"
	).all<{ id: string }>();
	const due = new Date(Date.now() + DEADLINES[g.kind]).toISOString();
	await Promise.all(
		admins.results.map((a) =>
			notify(env, {
				userId: a.id,
				type: 'legal_alert',
				target: 'grievance:' + g.id,
				text: g.repeat
					? `Still waiting: a ${g.kind.replaceAll('_', ' ')} grievance (reminder ${g.repeat})`
					: `New ${g.kind.replaceAll('_', ' ')} grievance, due by ${due.slice(11, 16)} UTC`,
				url: '/admin/grievances?item=' + g.id
			})
		)
	);
}

async function insert(
	env: Env,
	kind: GrievanceKind,
	row: { name: string; email: string; url: string | null; description: string; details: object },
	now: number
) {
	const id = ulid(now);
	await env.DB.prepare(
		`INSERT INTO grievances (id, type, complainant_name, complainant_email_enc, target_url, description, details,
		                         received_at, deadline, log, escalated_at, escalations)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
	)
		.bind(
			id,
			kind,
			row.name,
			await encrypt(row.email, env.DATA_KEY),
			row.url,
			row.description,
			JSON.stringify(row.details),
			now,
			now + DEADLINES[kind],
			JSON.stringify([{ at: now, step: 'received' }]),
			now
		)
		.run();
	return id;
}

/** Checkpoint 14: name, email, category, URL, description, and the accuracy box. */
export async function fileGrievance(env: Env, input: Record<string, unknown>, now = Date.now()) {
	const kind = input.kind;
	if (!(FORM_KINDS as readonly unknown[]).includes(kind))
		throw errors.badRequest('Pick what the complaint is about.', 'kind');
	const name = field(input.name, 'your name', 120);
	const email = field(input.email, 'your email', 254);
	if (!EMAIL_RE.test(email)) throw errors.badRequest('Add a valid email.', 'email');
	const url =
		typeof input.url === 'string' && input.url.trim() ? httpsUrl(input.url, 'the link') : null;
	const description = field(input.description, 'a description', 4000, 10);
	if (input.accurate !== true)
		throw errors.badRequest('Confirm the complaint is accurate.', 'accurate_required');
	const id = await insert(
		env,
		kind as GrievanceKind,
		{ name, email, url, description, details: { accurate: true } },
		now
	);
	return { id, kind: kind as GrievanceKind, deadline: now + DEADLINES[kind as GrievanceKind] };
}

/** Checkpoint 13: the Rule 75 copyright notice, all three boxes required. */
export async function fileCopyright(env: Env, input: Record<string, unknown>, now = Date.now()) {
	const name = field(input.name, 'the owner’s name', 120);
	const email = field(input.email, 'your email', 254);
	if (!EMAIL_RE.test(email)) throw errors.badRequest('Add a valid email.', 'email');
	const address = field(input.address, 'a postal address', 500);
	const work = field(input.work, 'a description of the work', 2000, 10);
	const url = httpsUrl(input.url, 'the link to the copy on Cleed');
	const proof = field(input.proof, 'proof of ownership', 2000, 5);
	const notFairDealing = field(input.notFairDealing, 'why this isn’t fair dealing', 2000, 10);
	for (const [key, message] of [
		['accurate', 'Confirm the information is accurate.'],
		['authorised', 'Confirm you are the owner or authorised to act.'],
		['suit', 'Confirm you will file a suit and send the court order within 21 days.']
	] as const)
		if (input[key] !== true) throw errors.badRequest(message, key + '_required');
	const id = await insert(
		env,
		'copyright',
		{
			name,
			email,
			url,
			description: work,
			details: { address, proof, notFairDealing, accurate: true, authorised: true, suit: true }
		},
		now
	);
	return { id, kind: 'copyright' as const, deadline: now + DEADLINES.copyright };
}

/** Every 15 minutes: repeat the alert for grievances nobody has acknowledged yet. */
export async function escalateGrievances(env: Env, now = Date.now()) {
	const due = await env.DB.prepare(
		`SELECT id, type, escalations FROM grievances INDEXED BY grievances_unacked
		  WHERE ack_at IS NULL AND resolved_at IS NULL AND received_at > ?
		    AND COALESCE(escalated_at, 0) <= ? LIMIT 25`
	)
		.bind(now - 30 * 24 * HOUR, now - ESCALATE_EVERY_MS + 60_000)
		.all<{ id: string; type: GrievanceKind; escalations: number }>();
	for (const g of due.results) {
		await env.DB.prepare(
			'UPDATE grievances SET escalated_at = ?, escalations = escalations + 1 WHERE id = ? AND ack_at IS NULL'
		)
			.bind(now, g.id)
			.run();
		await alertAdmins(env, { id: g.id, kind: g.type, repeat: g.escalations });
	}
	return { escalated: due.results.length };
}

export function grievanceConflict() {
	return new ApiError(409, 'grievance_conflict', 'This grievance has already changed.');
}
