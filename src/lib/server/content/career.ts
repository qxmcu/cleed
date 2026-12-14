// Career profile (build-spec › Career profile): entries per section with per-entry visibility,
// header picks, master and per-section toggles, linked builds, organisation suggestions,
// LinkedIn import (parsed in the browser; the server only receives the chosen entries), skills
// (max 5, "used in N builds") and work-email verification of a current job.
import { ApiError, errors } from '../errors.ts';
import { hmacHex } from '../keys.ts';
import { isEmailAddress, sendEmail } from '../email.ts';
import { ulid } from '../../shared/ulid.ts';
import {
	CAREER_KINDS,
	CAUSES,
	EMPLOYMENT_TYPES,
	LOCATION_TYPES,
	MAX_DESCRIPTION,
	MAX_IMPORT,
	MAX_LINKED_BUILDS,
	MAX_MEDIA_LINKS,
	MAX_SKILLS,
	ORG_MAX,
	PROFICIENCIES,
	SKILL_LEVELS,
	TITLE_MAX,
	VISIBILITIES,
	type CareerDetails,
	type CareerKind,
	type Visibility
} from '../../shared/career.ts';
import type { Db } from '../db.ts';
import type { SessionUser } from '../auth/session.ts';

const fail = (code: string, message: string, status = 400) => new ApiError(status, code, message);
const YM = /^\d{4}-(0[1-9]|1[0-2])$/;
const str = (v: unknown, max: number): string | null => {
	if (v === undefined || v === null) return null;
	if (typeof v !== 'string') throw errors.badRequest();
	const t = v.trim();
	if (t.length > max) throw fail('too_long', `Keep it under ${max} characters.`);
	return t || null;
};
const oneOf = <T extends readonly (readonly [string, string])[]>(list: T, v: unknown) =>
	typeof v === 'string' && list.some(([id]) => id === v) ? v : undefined;
const https = (v: unknown): string | null => {
	const s = str(v, 2048);
	if (!s) return null;
	try {
		const u = new URL(s);
		if (u.protocol !== 'https:') throw new Error();
		return u.toString();
	} catch {
		throw fail('url', 'Links must start with https://');
	}
};

export const VERIFY_VALID_MS = 365 * 86_400_000;
const CODE_TTL_MS = 15 * 60_000;
const CODE_ATTEMPTS = 5;

/** Free webmail domains can't verify a workplace (build-spec › Career profile). */
export const FREE_EMAIL_DOMAINS = new Set([
	'gmail.com',
	'googlemail.com',
	'yahoo.com',
	'yahoo.co.in',
	'ymail.com',
	'outlook.com',
	'hotmail.com',
	'live.com',
	'msn.com',
	'icloud.com',
	'me.com',
	'aol.com',
	'proton.me',
	'protonmail.com',
	'rediffmail.com',
	'zohomail.com',
	'zohomail.in',
	'gmx.com',
	'mail.com',
	'yandex.com',
	'tutanota.com'
]);

export type ParsedEntry = {
	kind: CareerKind;
	title: string;
	organisation: string | null;
	start: string | null;
	end: string | null;
	current: boolean;
	description: string | null;
	visibility: Visibility;
	details: CareerDetails;
	builds: string[];
	importHash: string | null;
};

/** Validates one entry. Required fields per section follow the spec's table. */
export function parseEntry(raw: unknown, defaults: { visibility: Visibility }): ParsedEntry {
	if (!raw || typeof raw !== 'object') throw errors.badRequest();
	const r = raw as Record<string, unknown>;
	const kind = r.kind as CareerKind;
	if (!CAREER_KINDS.includes(kind)) throw fail('kind', 'Pick a section.');
	const d = (r.details && typeof r.details === 'object' ? r.details : {}) as Record<
		string,
		unknown
	>;
	const title = str(r.title, TITLE_MAX) ?? '';
	const organisation = str(r.organisation, ORG_MAX);
	const current = r.current === true;
	const start = r.start ? String(r.start) : null;
	const end = current ? null : r.end ? String(r.end) : null;
	if ((start && !YM.test(start)) || (end && !YM.test(end)))
		throw fail('dates', 'Pick a month and year.');
	if (start && end && end < start) throw fail('dates', "The end can't be before the start.");
	const description = str(r.description, MAX_DESCRIPTION);
	const visibility = (
		VISIBILITIES.some(([v]) => v === r.visibility) ? r.visibility : defaults.visibility
	) as Visibility;

	const details: CareerDetails = {};
	const need = (ok: unknown, code: string, message: string) => {
		if (!ok) throw fail(code, message);
	};
	switch (kind) {
		case 'experience': {
			details.employmentType = oneOf(EMPLOYMENT_TYPES, d.employmentType);
			// "Self-employed" and freelance work may have no organisation.
			const solo =
				details.employmentType === 'self_employed' || details.employmentType === 'freelance';
			need(title, 'title', 'Add a title.');
			need(organisation || solo, 'organisation', 'Add the organisation.');
			need(start, 'dates', 'Add a start month.');
			details.location = str(d.location, 80) ?? undefined;
			details.locationType = oneOf(LOCATION_TYPES, d.locationType);
			if (Array.isArray(d.skills))
				details.skills = d.skills
					.slice(0, 10)
					.map((s) => str(s, 40))
					.filter((s): s is string => !!s);
			if (Array.isArray(d.mediaLinks)) {
				if (d.mediaLinks.length > MAX_MEDIA_LINKS)
					throw fail('media', `Up to ${MAX_MEDIA_LINKS} media links.`);
				details.mediaLinks = d.mediaLinks.map(https).filter((s): s is string => !!s);
			}
			break;
		}
		case 'education':
			need(organisation, 'organisation', 'Add the school.');
			details.degree = str(d.degree, 80) ?? undefined;
			details.field = str(d.field, 80) ?? undefined;
			details.grade = str(d.grade, 40) ?? undefined;
			details.activities = str(d.activities, 500) ?? undefined;
			break;
		case 'certification':
			need(title, 'title', 'Add the certificate name.');
			need(organisation, 'organisation', 'Add the issuing organisation.');
			details.noExpiry = d.noExpiry === true || undefined;
			details.credentialId = str(d.credentialId, 80) ?? undefined;
			details.credentialUrl = https(d.credentialUrl) ?? undefined;
			break;
		case 'volunteering':
			need(title, 'title', 'Add your role.');
			need(organisation, 'organisation', 'Add the organisation.');
			details.cause = oneOf(CAUSES, d.cause);
			break;
		case 'award':
			need(title, 'title', 'Add the award title.');
			details.associatedWith = typeof d.associatedWith === 'string' ? d.associatedWith : undefined;
			break;
		case 'language':
			need(title, 'title', 'Add the language.');
			details.proficiency = oneOf(PROFICIENCIES, d.proficiency);
			break;
		case 'skill':
			need(title, 'title', 'Add the skill.');
			details.level = oneOf(SKILL_LEVELS, d.level);
			break;
		case 'course':
			need(title, 'title', 'Add the course name.');
			details.number = str(d.number, 40) ?? undefined;
			details.associatedWith = typeof d.associatedWith === 'string' ? d.associatedWith : undefined;
			break;
	}
	for (const k of Object.keys(details) as (keyof CareerDetails)[])
		if (details[k] === undefined) delete details[k];

	const builds = Array.isArray(r.builds)
		? [
				...new Set(
					r.builds.filter((b): b is string => typeof b === 'string' && /^[0-9A-Z]{26}$/.test(b))
				)
			]
		: [];
	if (builds.length > MAX_LINKED_BUILDS)
		throw fail('builds', `Link up to ${MAX_LINKED_BUILDS} builds.`);
	const importHash =
		typeof r.importHash === 'string' && /^[a-f0-9]{16,64}$/.test(r.importHash)
			? r.importHash
			: null;
	return {
		kind,
		title,
		organisation,
		start,
		end,
		current,
		description,
		visibility,
		details,
		builds,
		importHash
	};
}

const defaultVisibility = (me: SessionUser): Visibility =>
	me.ageBand === '14-17' ? 'members' : 'public';

async function ownBuilds(env: Env, me: SessionUser, ids: string[]): Promise<string[]> {
	if (!ids.length) return [];
	const rows = await env.DB.prepare(
		`SELECT p.id FROM posts p WHERE p.id IN (${ids.map(() => '?').join(',')}) AND p.type = 'build'
		   AND p.status != 'deleted'
		   AND (p.author_id = ? OR EXISTS (SELECT 1 FROM collaborators c WHERE c.build_id = p.id
		        AND c.user_id = ? AND c.confirmed = 1 AND c.left_at IS NULL))`
	)
		.bind(...ids, me.id, me.id)
		.all<{ id: string }>();
	if (rows.results.length !== ids.length) throw fail('builds', 'Pick from your own builds.');
	return ids;
}

async function skillCount(env: Env, userId: string): Promise<number> {
	const r = await env.DB.prepare(
		"SELECT COUNT(*) AS n FROM career_entries WHERE user_id = ? AND kind = 'skill'"
	)
		.bind(userId)
		.first<{ n: number }>();
	return r?.n ?? 0;
}

function insertStatements(
	env: Env,
	me: SessionUser,
	e: ParsedEntry,
	id: string,
	now: number,
	source: string
) {
	return [
		env.DB.prepare(
			`INSERT INTO career_entries (id, user_id, kind, title, organisation, details, start_month, end_month,
			   is_current, description, visibility, source, import_hash, sort_order, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
		).bind(
			id,
			me.id,
			e.kind,
			e.title,
			e.organisation,
			JSON.stringify(e.details),
			e.start,
			e.end,
			e.current ? 1 : 0,
			e.description,
			e.visibility,
			source,
			e.importHash,
			now
		),
		...e.builds.map((b) =>
			env.DB.prepare(
				'INSERT OR IGNORE INTO career_entry_builds (entry_id, build_id) VALUES (?, ?)'
			).bind(id, b)
		)
	];
}

export async function createEntry(env: Env, me: SessionUser, raw: unknown, now = Date.now()) {
	const e = parseEntry(raw, { visibility: defaultVisibility(me) });
	if (e.kind === 'skill' && (await skillCount(env, me.id)) >= MAX_SKILLS)
		throw fail('max_skills', `You can add up to ${MAX_SKILLS} skills`, 409);
	await ownBuilds(env, me, e.builds);
	const id = ulid(now);
	await env.DB.batch(insertStatements(env, me, e, id, now, 'manual'));
	return { id };
}

async function ownEntry(env: Env, me: SessionUser, id: string) {
	const row = await env.DB.prepare(
		'SELECT id, kind, organisation, is_current, verified_domain FROM career_entries WHERE id = ? AND user_id = ?'
	)
		.bind(id, me.id)
		.first<{
			id: string;
			kind: CareerKind;
			organisation: string | null;
			is_current: number;
			verified_domain: string | null;
		}>();
	if (!row) throw errors.notFound();
	return row;
}

export async function updateEntry(
	env: Env,
	me: SessionUser,
	id: string,
	raw: unknown,
	now = Date.now()
) {
	const row = await ownEntry(env, me, id);
	const e = parseEntry(
		{ ...(raw as object), kind: row.kind },
		{ visibility: defaultVisibility(me) }
	);
	await ownBuilds(env, me, e.builds);
	// A verified badge belongs to one organisation; it goes if the organisation changes or the job ends.
	const keepBadge =
		!!row.verified_domain && e.current && (e.organisation ?? '') === (row.organisation ?? '');
	await env.DB.batch([
		env.DB.prepare(
			`UPDATE career_entries SET title = ?, organisation = ?, details = ?, start_month = ?, end_month = ?,
			   is_current = ?, description = ?, visibility = ?, updated_at = ?,
			   show_in_header = CASE WHEN ? THEN show_in_header ELSE 0 END,
			   verified_domain = CASE WHEN ? THEN verified_domain END,
			   verified_at = CASE WHEN ? THEN verified_at END,
			   email_hash = CASE WHEN ? THEN email_hash END
			 WHERE id = ?`
		).bind(
			e.title,
			e.organisation,
			JSON.stringify(e.details),
			e.start,
			e.end,
			e.current ? 1 : 0,
			e.description,
			e.visibility,
			now,
			e.current ? 1 : 0,
			keepBadge ? 1 : 0,
			keepBadge ? 1 : 0,
			keepBadge ? 1 : 0,
			id
		),
		env.DB.prepare('DELETE FROM career_entry_builds WHERE entry_id = ?').bind(id),
		...e.builds.map((b) =>
			env.DB.prepare('INSERT INTO career_entry_builds (entry_id, build_id) VALUES (?, ?)').bind(
				id,
				b
			)
		)
	]);
	return { id };
}

export async function deleteEntry(env: Env, me: SessionUser, id: string) {
	await ownEntry(env, me, id);
	await env.DB.prepare('DELETE FROM career_entries WHERE id = ?').bind(id).run();
	return { deleted: true };
}

/** Drag to reorder within one section. */
export async function reorder(env: Env, me: SessionUser, raw: unknown) {
	const r = (raw ?? {}) as { kind?: unknown; ids?: unknown };
	if (!CAREER_KINDS.includes(r.kind as CareerKind) || !Array.isArray(r.ids) || r.ids.length > 100)
		throw errors.badRequest();
	const ids = r.ids.filter((i): i is string => typeof i === 'string');
	const rows = await env.DB.prepare('SELECT id FROM career_entries WHERE user_id = ? AND kind = ?')
		.bind(me.id, r.kind)
		.all<{ id: string }>();
	const mine = new Set(rows.results.map((x) => x.id));
	if (ids.length !== mine.size || ids.some((i) => !mine.has(i))) throw errors.badRequest();
	await env.DB.batch(
		ids.map((id, i) =>
			env.DB.prepare('UPDATE career_entries SET sort_order = ? WHERE id = ?').bind(i + 1, id)
		)
	);
	return { ok: true };
}

export type CareerSettings = { show: boolean; hiddenSections: CareerKind[] };

export function careerSettings(prefs: Record<string, unknown>): CareerSettings {
	const c = (prefs.career ?? {}) as Partial<CareerSettings>;
	return {
		show: c.show !== false,
		hiddenSections: Array.isArray(c.hiddenSections)
			? c.hiddenSections.filter((k) => CAREER_KINDS.includes(k))
			: []
	};
}

/** Master and per-section toggles, and the header picks (one current job, one current school). */
export async function saveSettings(env: Env, me: SessionUser, raw: unknown) {
	const r = (raw ?? {}) as Record<string, unknown>;
	const current = careerSettings(me.prefs as Record<string, unknown>);
	const next: CareerSettings = {
		show: typeof r.show === 'boolean' ? r.show : current.show,
		hiddenSections: Array.isArray(r.hiddenSections)
			? (r.hiddenSections.filter((k) => CAREER_KINDS.includes(k as CareerKind)) as CareerKind[])
			: current.hiddenSections
	};
	const statements: D1PreparedStatement[] = [
		env.DB.prepare(
			"UPDATE users SET prefs = json_set(prefs, '$.career', json(?)) WHERE id = ?"
		).bind(JSON.stringify(next), me.id)
	];
	for (const [key, kind] of [
		['headerExperience', 'experience'],
		['headerEducation', 'education']
	] as const) {
		if (!(key in r)) continue;
		const id = r[key];
		if (id !== null && typeof id !== 'string') throw errors.badRequest();
		if (id) {
			const row = await env.DB.prepare(
				'SELECT is_current FROM career_entries WHERE id = ? AND user_id = ? AND kind = ?'
			)
				.bind(id, me.id, kind)
				.first<{ is_current: number }>();
			if (!row) throw errors.notFound();
			if (!row.is_current)
				throw fail('not_current', 'Only a current entry can show in the header.');
		}
		statements.push(
			env.DB.prepare(
				'UPDATE career_entries SET show_in_header = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE user_id = ? AND kind = ?'
			).bind(id ?? '', me.id, kind)
		);
	}
	await env.DB.batch(statements);
	return next;
}

/** LinkedIn import: the browser parsed the file; this saves the entries the member chose. Rows
 *  already imported (same import hash) are skipped, so re-imports never overwrite manual edits. */
export async function importEntries(env: Env, me: SessionUser, raw: unknown, now = Date.now()) {
	const list = (raw as { entries?: unknown })?.entries;
	if (!Array.isArray(list) || !list.length) throw fail('empty', 'Pick at least one entry.');
	if (list.length > MAX_IMPORT) throw fail('too_many', `Up to ${MAX_IMPORT} entries at a time.`);
	const parsed: ParsedEntry[] = [];
	let invalid = 0;
	for (const item of list) {
		try {
			parsed.push(
				parseEntry({ ...(item as object), builds: [] }, { visibility: defaultVisibility(me) })
			);
		} catch {
			invalid++;
		}
	}
	const existing = await env.DB.prepare(
		'SELECT import_hash FROM career_entries WHERE user_id = ? AND import_hash IS NOT NULL'
	)
		.bind(me.id)
		.all<{ import_hash: string }>();
	const seen = new Set(existing.results.map((r) => r.import_hash));
	let skills = await skillCount(env, me.id);
	const statements: D1PreparedStatement[] = [];
	let saved = 0;
	let skipped = 0;
	for (const [i, e] of parsed.entries()) {
		if (e.importHash && seen.has(e.importHash)) {
			skipped++;
			continue;
		}
		if (e.kind === 'skill') {
			if (skills >= MAX_SKILLS) {
				skipped++;
				continue;
			}
			skills++;
		}
		if (e.importHash) seen.add(e.importHash);
		statements.push(...insertStatements(env, me, e, ulid(now + i), now, 'linkedin_import'));
		saved++;
	}
	if (statements.length) await env.DB.batch(statements);
	return { saved, skipped, invalid };
}

/** Organisation names from other members' entries, for the free-text field's suggestions. */
export async function suggestOrganisations(db: Db, q: string) {
	const t = q.trim().slice(0, 60);
	if (t.length < 2) return [];
	const rows = await db.all<{ organisation: string }>(
		`SELECT DISTINCT organisation FROM career_entries INDEXED BY career_entries_org
		  WHERE organisation COLLATE NOCASE >= ? AND organisation COLLATE NOCASE < ?
		    AND visibility = 'public' LIMIT 8`,
		t,
		`${t}\u{10FFFF}`
	);
	return rows.map((r) => r.organisation);
}

// ───────────────────────────── Reading ─────────────────────────────

export type CareerEntryView = {
	id: string;
	kind: CareerKind;
	title: string;
	organisation: string | null;
	start: string | null;
	end: string | null;
	current: boolean;
	description: string | null;
	visibility: Visibility;
	details: CareerDetails;
	showInHeader: boolean;
	source: 'manual' | 'linkedin_import';
	importHash: string | null;
	verifiedDomain: string | null;
	builds: { id: string; name: string; url: string }[];
	usedInBuilds?: number;
};

type EntryRow = {
	id: string;
	kind: CareerKind;
	title: string;
	organisation: string | null;
	details: string;
	start_month: string | null;
	end_month: string | null;
	is_current: number;
	description: string | null;
	visibility: Visibility;
	show_in_header: number;
	source: 'manual' | 'linkedin_import';
	import_hash: string | null;
	verified_domain: string | null;
	verified_at: number | null;
};

/** A member's career as the viewer may see it. Own profile: everything; members: Public and
 *  Members only; everyone else: Public. The master and section toggles hide sections from others. */
export async function loadCareer(
	db: Db,
	viewer: SessionUser | null,
	user: { id: string; prefs: Record<string, unknown> },
	now = Date.now()
) {
	const own = !!viewer && viewer.id === user.id;
	const settings = careerSettings(user.prefs);
	if (!own && !settings.show) return { entries: [] as CareerEntryView[], settings, hidden: true };
	const member = !!viewer && viewer.status === 'active';
	const vis = own ? ['public', 'members', 'only_me'] : member ? ['public', 'members'] : ['public'];
	const rows = await db.all<EntryRow>(
		`SELECT id, kind, title, organisation, details, start_month, end_month, is_current, description, visibility,
		        show_in_header, source, import_hash, verified_domain, verified_at
		   FROM career_entries INDEXED BY career_entries_user
		  WHERE user_id = ? AND visibility IN (${vis.map(() => '?').join(',')})
		  ORDER BY kind, sort_order, is_current DESC, start_month DESC, created_at DESC LIMIT 300`,
		user.id,
		...vis
	);
	const visible = own ? rows : rows.filter((r) => !settings.hiddenSections.includes(r.kind));
	const ids = visible.map((r) => r.id);
	const links = ids.length
		? await db.all<{ entry_id: string; id: string; slug: string; name: string }>(
				`SELECT l.entry_id, p.id, p.slug, b.name FROM career_entry_builds l
				   JOIN posts p ON p.id = l.build_id JOIN builds b ON b.post_id = p.id
				  WHERE l.entry_id IN (${ids.map(() => '?').join(',')}) AND p.status = 'live'`,
				...ids
			)
		: [];
	const skills = visible.filter((r) => r.kind === 'skill');
	const counts = skills.length
		? await skillUsage(
				db,
				user.id,
				skills.map((s) => s.title)
			)
		: {};
	const entries: CareerEntryView[] = visible.map((r) => {
		let details: CareerDetails;
		try {
			details = JSON.parse(r.details) as CareerDetails;
		} catch {
			details = {};
		}
		const verified =
			!!r.verified_domain && !!r.verified_at && now - r.verified_at < VERIFY_VALID_MS;
		return {
			id: r.id,
			kind: r.kind,
			title: r.title,
			organisation: r.organisation,
			start: r.start_month,
			end: r.end_month,
			current: r.is_current === 1,
			description: r.description,
			visibility: r.visibility,
			details,
			showInHeader: r.show_in_header === 1,
			source: r.source,
			importHash: own ? r.import_hash : null,
			verifiedDomain: verified ? r.verified_domain : null,
			builds: links
				.filter((l) => l.entry_id === r.id)
				.map((l) => ({ id: l.id, name: l.name, url: `/b/${l.id}/${l.slug}` })),
			...(r.kind === 'skill' ? { usedInBuilds: counts[r.title.toLowerCase()] ?? 0 } : {})
		};
	});
	return { entries, settings, hidden: false };
}

/** How many of the member's live builds list each skill in their stack tags. */
export async function skillUsage(db: Db, userId: string, skills: string[]) {
	const rows = await db.all<{ stack: string }>(
		`SELECT b.stack FROM posts p INDEXED BY posts_author_created JOIN builds b ON b.post_id = p.id
		  WHERE p.author_id = ? AND p.type = 'build' AND p.status = 'live' ORDER BY p.created_at DESC LIMIT 200`,
		userId
	);
	const want = new Set(skills.map((s) => s.toLowerCase()));
	const out: Record<string, number> = {};
	for (const r of rows) {
		let tags: string[];
		try {
			tags = JSON.parse(r.stack) as string[];
		} catch {
			tags = [];
		}
		for (const t of new Set(tags.map((x) => x.toLowerCase())))
			if (want.has(t)) out[t] = (out[t] ?? 0) + 1;
	}
	return out;
}

// ───────────────────────────── Work-email verification ─────────────────────────────

/** Hidden in production until an email provider is connected (build-spec › Career profile). */
export function verificationAvailable(env: Env): boolean {
	return env.APP_ENV !== 'production' || env.EMAIL_MODE !== 'dev_outbox';
}

/** Work-email verification codes a member can request per UTC day. */
export const WORK_EMAIL_CODES_PER_DAY = 3;

export async function startVerification(
	env: Env,
	me: SessionUser,
	id: string,
	raw: unknown,
	now = Date.now()
) {
	if (!verificationAvailable(env))
		throw fail('verification_unavailable', 'Work-email verification isn’t available yet.', 503);
	const row = await ownEntry(env, me, id);
	if (row.kind !== 'experience' || !row.is_current)
		throw fail('not_current', 'Only a current job can be verified.');
	const email = str((raw as { email?: unknown })?.email, 254)?.toLowerCase() ?? '';
	if (!isEmailAddress(email)) throw fail('email', 'Enter your work email.');
	const domain = email.slice(email.lastIndexOf('@') + 1);
	if (FREE_EMAIL_DOMAINS.has(domain))
		throw fail(
			'free_email',
			'Use your work email at the company’s domain, not a free email address.'
		);
	// Codes go to any address the member types, so they are capped per member per day: this keeps
	// Cleed from being used to send mail to strangers and protects the Resend daily quota that
	// parent-consent and security emails share.
	const counterKey = `work_email:${me.id}:${new Date(now).toISOString().slice(0, 10)}`;
	const sent = await env.DB.prepare('SELECT value FROM counters WHERE key = ?')
		.bind(counterKey)
		.first<{ value: number }>();
	if ((sent?.value ?? 0) >= WORK_EMAIL_CODES_PER_DAY)
		throw fail(
			'code_limit',
			`You can request up to ${WORK_EMAIL_CODES_PER_DAY} codes a day. Try again tomorrow.`,
			429
		);
	await env.DB.prepare(
		'INSERT INTO counters (key, value) VALUES (?, 1) ON CONFLICT (key) DO UPDATE SET value = value + 1'
	)
		.bind(counterKey)
		.run();
	const code = String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');
	const [codeHash, emailHash] = await Promise.all([
		hmacHex(env.DATA_KEY, `career-code:${id}:${code}`),
		hmacHex(env.DATA_KEY, `career-email:${email}`)
	]);
	await env.DB.prepare(
		`INSERT INTO career_verifications (entry_id, user_id, domain, email_hash, code_hash, attempts, expires_at, created_at)
		 VALUES (?, ?, ?, ?, ?, 0, ?, ?)
		 ON CONFLICT (entry_id) DO UPDATE SET domain = excluded.domain, email_hash = excluded.email_hash,
		   code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at, created_at = excluded.created_at`
	)
		.bind(id, me.id, domain, emailHash, codeHash, now + CODE_TTL_MS, now)
		.run();
	await sendEmail(env, {
		to: email,
		template: 'work_email_code',
		subject: 'Your cleed. verification code',
		body: `Your code is ${code}. It expires in 15 minutes. If you didn't ask for this, ignore this email.`,
		userId: me.id
	});
	return { domain, expiresAt: now + CODE_TTL_MS };
}

export async function confirmVerification(
	env: Env,
	me: SessionUser,
	id: string,
	raw: unknown,
	now = Date.now()
) {
	await ownEntry(env, me, id);
	const code = String((raw as { code?: unknown })?.code ?? '').trim();
	const v = await env.DB.prepare(
		'SELECT domain, email_hash, code_hash, attempts, expires_at FROM career_verifications WHERE entry_id = ? AND user_id = ?'
	)
		.bind(id, me.id)
		.first<{
			domain: string;
			email_hash: string;
			code_hash: string;
			attempts: number;
			expires_at: number;
		}>();
	if (!v || v.expires_at < now || v.attempts >= CODE_ATTEMPTS)
		throw fail('code_expired', 'That code has expired. Send a new one.');
	const hash = await hmacHex(env.DATA_KEY, `career-code:${id}:${code}`);
	if (!/^\d{6}$/.test(code) || hash !== v.code_hash) {
		await env.DB.prepare(
			'UPDATE career_verifications SET attempts = attempts + 1 WHERE entry_id = ?'
		)
			.bind(id)
			.run();
		throw fail('code', 'That code doesn’t match.');
	}
	// Only the domain, the date and a hash of the email are kept.
	await env.DB.batch([
		env.DB.prepare(
			'UPDATE career_entries SET verified_domain = ?, verified_at = ?, email_hash = ? WHERE id = ?'
		).bind(v.domain, now, v.email_hash, id),
		env.DB.prepare('DELETE FROM career_verifications WHERE entry_id = ?').bind(id)
	]);
	return { verifiedDomain: v.domain };
}
