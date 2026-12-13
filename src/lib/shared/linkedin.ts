// LinkedIn import (build-spec › Career profile › Optional: import from LinkedIn). Runs in the
// member's browser only: reads their own data download (the ZIP, or the CSVs from it), keeps
// Positions, Education, Certifications, Languages, Skills, Honors and Volunteering, ignores
// everything else, and turns rows into career entries for the review screen. Nothing here
// touches the network; the browser sends only the entries the member ticks.
import type { CareerInput, CareerKind } from './career.ts';

export const LINKEDIN_FILES = {
	'positions.csv': 'experience',
	'education.csv': 'education',
	'certifications.csv': 'certification',
	'languages.csv': 'language',
	'skills.csv': 'skill',
	'honors.csv': 'award',
	'volunteering.csv': 'volunteering'
} as const satisfies Record<string, CareerKind>;
type LinkedInFile = keyof typeof LINKEDIN_FILES;

export type ImportRow =
	| { ok: true; file: string; line: number; entry: CareerInput & { importHash: string } }
	| { ok: false; file: string; line: number; reason: string };

// ───────────────────────────── ZIP ─────────────────────────────

const MAX_ENTRY_BYTES = 5 * 1024 * 1024;

/** Reads the wanted CSVs from a ZIP with the browser's own DecompressionStream. */
export async function readZip(bytes: Uint8Array): Promise<Map<string, string>> {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	// End of central directory: the last 0x06054b50 signature in the final 64 KB.
	let eocd = -1;
	for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
		if (view.getUint32(i, true) === 0x06054b50) {
			eocd = i;
			break;
		}
	}
	if (eocd < 0) throw new Error('not_zip');
	const count = view.getUint16(eocd + 10, true);
	let p = view.getUint32(eocd + 16, true);
	const out = new Map<string, string>();
	const decoder = new TextDecoder();
	for (let n = 0; n < count && p + 46 <= bytes.length; n++) {
		if (view.getUint32(p, true) !== 0x02014b50) throw new Error('bad_zip');
		const method = view.getUint16(p + 10, true);
		const compSize = view.getUint32(p + 20, true);
		const size = view.getUint32(p + 24, true);
		const nameLen = view.getUint16(p + 28, true);
		const extraLen = view.getUint16(p + 30, true);
		const commentLen = view.getUint16(p + 32, true);
		const local = view.getUint32(p + 42, true);
		const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
		p += 46 + nameLen + extraLen + commentLen;
		const base = name.split('/').pop()!.toLowerCase();
		if (!(base in LINKEDIN_FILES) || size > MAX_ENTRY_BYTES) continue;
		if (view.getUint32(local, true) !== 0x04034b50) throw new Error('bad_zip');
		const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
		const data = bytes.subarray(start, start + compSize);
		let raw: Uint8Array;
		if (method === 0) raw = data;
		else if (method === 8) raw = await inflate(data);
		else continue;
		out.set(base, decoder.decode(raw));
	}
	return out;
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
	const stream = new Blob([data as BlobPart])
		.stream()
		.pipeThrough(new DecompressionStream('deflate-raw'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ───────────────────────────── CSV ─────────────────────────────

/** RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes, CRLF or LF. */
export function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const s = text.replace(/^\uFEFF/, '');
	for (let i = 0; i < s.length; i++) {
		const ch = s[i]!;
		if (quoted) {
			if (ch === '"') {
				if (s[i + 1] === '"') {
					field += '"';
					i++;
				} else quoted = false;
			} else field += ch;
		} else if (ch === '"' && field === '') quoted = true;
		else if (ch === ',') {
			row.push(field);
			field = '';
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && s[i + 1] === '\n') i++;
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
		} else field += ch;
	}
	if (field !== '' || row.length) {
		row.push(field);
		rows.push(row);
	}
	return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// ───────────────────────────── Dates ─────────────────────────────

const MONTHS: Record<string, string> = {
	jan: '01',
	feb: '02',
	mar: '03',
	apr: '04',
	may: '05',
	jun: '06',
	jul: '07',
	aug: '08',
	sep: '09',
	oct: '10',
	nov: '11',
	dec: '12'
};

/** "Jun 2024", "2024", "2024-06", "06/2024" or "Jun 15, 2024" → "2024-06" (year only → January). */
export function parseMonth(v: string | undefined): string | null | 'bad' {
	const t = (v ?? '').trim();
	if (!t) return null;
	let m = /^([A-Za-z]{3})[a-z]*\.?\s+(?:\d{1,2},\s*)?(\d{4})$/.exec(t);
	if (m && MONTHS[m[1]!.toLowerCase()]) return `${m[2]}-${MONTHS[m[1]!.toLowerCase()]}`;
	m = /^(\d{4})$/.exec(t);
	if (m) return `${m[1]}-01`;
	m = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(t);
	if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2]}`;
	m = /^(\d{1,2})\/(\d{4})$/.exec(t);
	if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return `${m[2]}-${m[1]!.padStart(2, '0')}`;
	return 'bad';
}

// ───────────────────────────── Rows → entries ─────────────────────────────

/** FNV-1a 64-bit as hex: a stable fingerprint of an imported row, so re-imports skip it. */
export function rowHash(parts: (string | null | undefined)[]): string {
	let h = 0xcbf29ce484222325n;
	const s = parts.map((p) => (p ?? '').trim().toLowerCase()).join('␟');
	for (const byte of new TextEncoder().encode(s)) {
		h ^= BigInt(byte);
		h = (h * 0x100000001b3n) & 0xffffffffffffffffn;
	}
	return h.toString(16).padStart(16, '0');
}

const PROFICIENCY: [RegExp, string][] = [
	[/native|bilingual/i, 'native'],
	[/full professional/i, 'full_professional'],
	[/professional working/i, 'professional_working'],
	[/limited working/i, 'limited_working'],
	[/elementary/i, 'elementary']
];

const CAUSE: [RegExp, string][] = [
	[/educat/i, 'education'],
	[/environment|animal|climate/i, 'environment'],
	[/health|medic/i, 'health'],
	[/science|technology/i, 'tech_for_good']
];

/** Turns one file's rows into entries, or a "Couldn't read this row" marker for broken rows. */
export function mapFile(file: string, text: string): ImportRow[] {
	const name = file.toLowerCase() as LinkedInFile;
	const kind = LINKEDIN_FILES[name];
	if (!kind) return [];
	const rows = parseCsv(text);
	// Some exports put a "Notes:" preamble above the header; the header is the first row that
	// has the columns this file needs.
	const want: Record<LinkedInFile, string> = {
		'positions.csv': 'title',
		'education.csv': 'school name',
		'certifications.csv': 'name',
		'languages.csv': 'name',
		'skills.csv': 'name',
		'honors.csv': 'title',
		'volunteering.csv': 'role'
	};
	const h = rows.findIndex((r) => r.some((c) => c.trim().toLowerCase() === want[name]));
	if (h < 0) return [{ ok: false, file, line: 1, reason: 'missing_header' }];
	const header = rows[h]!.map((c) => c.trim().toLowerCase());
	const out: ImportRow[] = [];
	for (let i = h + 1; i < rows.length; i++) {
		const r = rows[i]!;
		const line = i + 1;
		const get = (col: string) => {
			const idx = header.indexOf(col);
			return idx >= 0 ? (r[idx] ?? '').trim() : '';
		};
		const bad = (reason: string): ImportRow => ({ ok: false, file, line, reason });
		if (r.length > header.length + 2) {
			out.push(bad('columns'));
			continue;
		}
		const dates = (a: string, b: string) => {
			const start = parseMonth(get(a));
			const end = parseMonth(get(b));
			if (start === 'bad' || end === 'bad') return null;
			if (start && end && end < start) return null;
			return { start, end };
		};
		let entry: CareerInput | null = null;
		let reason = 'missing';
		switch (kind) {
			case 'experience': {
				const d = dates('started on', 'finished on');
				if (!d) reason = 'dates';
				else if (get('title') && get('company name') && d.start)
					entry = {
						kind,
						title: get('title'),
						organisation: get('company name'),
						start: d.start,
						end: d.end,
						current: !d.end,
						description: get('description') || null,
						details: get('location') ? { location: get('location') } : {}
					};
				break;
			}
			case 'education': {
				const d = dates('start date', 'end date');
				if (!d) reason = 'dates';
				else if (get('school name'))
					entry = {
						kind,
						title: get('degree name'),
						organisation: get('school name'),
						start: d.start,
						end: d.end,
						current: false,
						description: get('notes') || null,
						details: {
							...(get('degree name') ? { degree: get('degree name') } : {}),
							...(get('activities') ? { activities: get('activities') } : {})
						}
					};
				break;
			}
			case 'certification': {
				const d = dates('started on', 'finished on');
				const url = get('url');
				if (!d) reason = 'dates';
				else if (get('name') && get('authority'))
					entry = {
						kind,
						title: get('name'),
						organisation: get('authority'),
						start: d.start,
						end: d.end,
						details: {
							...(d.end ? {} : { noExpiry: true }),
							...(get('license number') ? { credentialId: get('license number') } : {}),
							...(/^https:\/\//i.test(url) ? { credentialUrl: url } : {})
						}
					};
				break;
			}
			case 'language': {
				if (get('name')) {
					const p = PROFICIENCY.find(([re]) => re.test(get('proficiency')))?.[1];
					entry = { kind, title: get('name'), details: p ? { proficiency: p } : {} };
				}
				break;
			}
			case 'skill':
				if (get('name')) entry = { kind, title: get('name'), details: {} };
				break;
			case 'award': {
				const issued = parseMonth(get('issued on'));
				if (issued === 'bad') reason = 'dates';
				else if (get('title'))
					entry = {
						kind,
						title: get('title'),
						start: issued,
						description: get('description') || null,
						details: {}
					};
				break;
			}
			case 'volunteering': {
				const d = dates('started on', 'finished on');
				if (!d) reason = 'dates';
				else if (get('role') && get('company name')) {
					const cause = get('cause')
						? (CAUSE.find(([re]) => re.test(get('cause')))?.[1] ?? 'other')
						: undefined;
					entry = {
						kind,
						title: get('role'),
						organisation: get('company name'),
						start: d.start,
						end: d.end,
						description: get('description') || null,
						details: cause ? { cause } : {}
					};
				}
				break;
			}
		}
		if (!entry) {
			out.push(bad(reason));
			continue;
		}
		if ((entry.title?.length ?? 0) > 120 || (entry.organisation?.length ?? 0) > 120) {
			out.push(bad('too_long'));
			continue;
		}
		if (entry.description && entry.description.length > 2000)
			entry.description = `${entry.description.slice(0, 1999)}…`;
		const importHash = rowHash([
			kind,
			entry.title,
			entry.organisation,
			entry.start,
			entry.end,
			entry.description,
			JSON.stringify(entry.details)
		]);
		out.push({ ok: true, file, line, entry: { ...entry, importHash } });
	}
	return out;
}

/** Same role at the same place and start: a changed row is offered again, never overwriting. */
export const identityKey = (e: Pick<CareerInput, 'kind' | 'title' | 'organisation' | 'start'>) =>
	[e.kind, e.title, e.organisation ?? '', e.start ?? ''].join('|').toLowerCase();

export type ReviewGroup = { kind: CareerKind; rows: ImportRow[] };

/** Everything the review screen needs: rows per section, with already-imported rows dropped and
 *  changed ones flagged. */
export function planImport(
	files: Map<string, string>,
	existing: {
		importHash: string | null;
		kind: CareerKind;
		title: string;
		organisation: string | null;
		start: string | null;
	}[]
) {
	const hashes = new Set(existing.map((e) => e.importHash).filter(Boolean));
	const identities = new Set(existing.map(identityKey));
	const groups = new Map<CareerKind, (ImportRow & { changed?: boolean })[]>();
	let unchanged = 0;
	for (const [file, text] of files) {
		for (const row of mapFile(file, text)) {
			const kind = LINKEDIN_FILES[file as LinkedInFile];
			if (row.ok && hashes.has(row.entry.importHash)) {
				unchanged++;
				continue;
			}
			const list = groups.get(kind) ?? [];
			list.push(row.ok ? { ...row, changed: identities.has(identityKey(row.entry)) } : row);
			groups.set(kind, list);
		}
	}
	return { groups, unchanged };
}
