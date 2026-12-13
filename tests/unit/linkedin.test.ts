// LinkedIn import parsing (build-spec › Career profile › Optional: import from LinkedIn): the ZIP
// and CSVs are read in the browser; broken rows become "Couldn't read this row".
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	mapFile,
	parseCsv,
	parseMonth,
	planImport,
	readZip,
	rowHash
} from '#lib/shared/linkedin.ts';
import { durationLabel } from '#lib/shared/career.ts';

const dir = join(import.meta.dirname, '../fixtures/linkedin');
const read = (f: string) => readFileSync(join(dir, f), 'utf8');

/** A minimal ZIP writer for the test: deflate-raw entries plus a central directory. */
async function zip(files: Record<string, string>, folder = 'Basic_LinkedInDataExport_12-13-2026/') {
	const enc = new TextEncoder();
	const locals: Uint8Array[] = [];
	const central: Uint8Array[] = [];
	let offset = 0;
	for (const [name, text] of Object.entries(files)) {
		const raw = enc.encode(text);
		const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'));
		const data = new Uint8Array(await new Response(stream).arrayBuffer());
		const n = enc.encode(folder + name);
		const lh = new Uint8Array(30 + n.length);
		const lv = new DataView(lh.buffer);
		lv.setUint32(0, 0x04034b50, true);
		lv.setUint16(8, 8, true);
		lv.setUint32(18, data.length, true);
		lv.setUint32(22, raw.length, true);
		lv.setUint16(26, n.length, true);
		lh.set(n, 30);
		const ch = new Uint8Array(46 + n.length);
		const cv = new DataView(ch.buffer);
		cv.setUint32(0, 0x02014b50, true);
		cv.setUint16(10, 8, true);
		cv.setUint32(20, data.length, true);
		cv.setUint32(24, raw.length, true);
		cv.setUint16(28, n.length, true);
		cv.setUint32(42, offset, true);
		ch.set(n, 46);
		locals.push(lh, data);
		central.push(ch);
		offset += lh.length + data.length;
	}
	const cdSize = central.reduce((s, c) => s + c.length, 0);
	const end = new Uint8Array(22);
	const ev = new DataView(end.buffer);
	ev.setUint32(0, 0x06054b50, true);
	ev.setUint16(8, central.length, true);
	ev.setUint16(10, central.length, true);
	ev.setUint32(12, cdSize, true);
	ev.setUint32(16, offset, true);
	const parts = [...locals, ...central, end];
	const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
	let p = 0;
	for (const part of parts) {
		out.set(part, p);
		p += part.length;
	}
	return out;
}

describe('CSV', () => {
	it('handles quotes, doubled quotes, commas and newlines inside fields, CRLF and a BOM', () => {
		const rows = parseCsv('﻿a,b\r\n"x, y","He said ""hi""\nthere"\r\n,\n');
		expect(rows).toEqual([
			['a', 'b'],
			['x, y', 'He said "hi"\nthere']
		]);
	});
});

describe('dates', () => {
	it.each([
		['Jun 2024', '2024-06'],
		['2024', '2024-01'],
		['2024-06', '2024-06'],
		['06/2024', '2024-06'],
		['Jun 15, 2024', '2024-06'],
		['', null],
		['Smarch 2026', 'bad'],
		['13/2025', 'bad']
	])('%s → %s', (input, out) => expect(parseMonth(input)).toBe(out));

	it('shows durations the way the profile does', () => {
		const now = new Date(Date.UTC(2026, 11, 13));
		expect(durationLabel('2026-06', null, true, now)).toBe('Jun 2026 – Present · 7 mos');
		expect(durationLabel('2024-01', '2026-03', false, now)).toBe(
			'Jan 2024 – Mar 2026 · 2 yrs 3 mos'
		);
	});
});

describe('mapping each file', () => {
	it('Positions: current job, a finished role, and broken rows', () => {
		const rows = mapFile('positions.csv', read('Positions.csv'));
		expect(rows).toHaveLength(5);
		const [intern, trainee, badMonth, noCompany, backwards] = rows;
		expect(intern).toMatchObject({
			ok: true,
			entry: {
				kind: 'experience',
				title: 'Frontend Intern',
				organisation: 'Zoho',
				start: '2026-06',
				end: null,
				current: true,
				description: 'Built the settings page, with "dark mode".\nSecond line.',
				details: { location: 'Chennai' }
			}
		});
		expect(trainee).toMatchObject({ ok: true, entry: { end: '2026-05', current: false } });
		expect(badMonth).toMatchObject({ ok: false, reason: 'dates', line: 4 });
		expect(noCompany).toMatchObject({ ok: false, reason: 'missing' });
		expect(backwards).toMatchObject({ ok: false, reason: 'dates' });
	});

	it('Education, Certifications, Languages, Skills, Honours and Volunteering', () => {
		const edu = mapFile('education.csv', read('Education.csv'));
		expect(edu[0]).toMatchObject({
			ok: true,
			entry: {
				kind: 'education',
				organisation: 'CET Trivandrum',
				start: '2023-01',
				end: '2027-01',
				details: { degree: 'B.Tech', activities: 'Robotics club' }
			}
		});
		const certs = mapFile('certifications.csv', read('Certifications.csv'));
		expect(certs[0]).toMatchObject({
			ok: true,
			entry: {
				details: { credentialId: 'ABC-123', credentialUrl: 'https://aws.amazon.com/verify/123' }
			}
		});
		// http credential links are dropped, not imported.
		expect(certs[1]).toMatchObject({ ok: true, entry: { details: { noExpiry: true } } });
		expect((certs[1] as { entry: { details: object } }).entry.details).not.toHaveProperty(
			'credentialUrl'
		);

		const langs = mapFile('languages.csv', read('Languages.csv'));
		expect(langs.map((l) => l.ok && [l.entry.title, l.entry.details?.proficiency])).toEqual([
			['Malayalam', 'native'],
			['English', 'full_professional'],
			['हिन्दी', 'limited_working']
		]);
		expect(mapFile('skills.csv', read('Skills.csv'))).toHaveLength(2);
		const honors = mapFile('honors.csv', read('Honors.csv'));
		expect(honors[0]).toMatchObject({
			ok: true,
			entry: { title: "Winner, HACK'TVM 2026", start: '2026-03' }
		});
		expect(honors[1]).toMatchObject({ ok: false, reason: 'dates' });
		expect(mapFile('volunteering.csv', read('Volunteering.csv'))[0]).toMatchObject({
			ok: true,
			entry: { title: 'Mentor', organisation: 'Code Club', details: { cause: 'tech_for_good' } }
		});
	});

	it('finds the header below a "Notes:" preamble and flags a missing header', () => {
		const withNotes = 'Notes:\n"When exporting, some fields may be empty"\n\nName\nRust\n';
		expect(mapFile('skills.csv', withNotes)).toMatchObject([
			{ ok: true, entry: { title: 'Rust' } }
		]);
		expect(mapFile('skills.csv', 'Foo,Bar\n1,2\n')).toMatchObject([
			{ ok: false, reason: 'missing_header' }
		]);
		expect(mapFile('connections.csv', 'Name\nx\n')).toEqual([]);
	});

	it('gives the same row the same fingerprint, and a changed row a new one', () => {
		expect(rowHash(['a', 'B '])).toBe(rowHash(['A', 'b']));
		expect(rowHash(['a', 'b'])).not.toBe(rowHash(['a', 'c']));
		expect(rowHash(['x'])).toMatch(/^[a-f0-9]{16}$/);
	});
});

describe('the ZIP and re-import', () => {
	it('reads only the wanted CSVs from the archive, in its folder', async () => {
		const files = Object.fromEntries(readdirSync(dir).map((f) => [f, read(f)]));
		const found = await readZip(await zip(files));
		expect([...found.keys()].sort()).toEqual([
			'certifications.csv',
			'education.csv',
			'honors.csv',
			'languages.csv',
			'positions.csv',
			'skills.csv',
			'volunteering.csv'
		]);
		expect(found.get('skills.csv')).toContain('Svelte');
	});

	it('rejects a file that is not a ZIP', async () => {
		await expect(readZip(new TextEncoder().encode('hello'))).rejects.toThrow('not_zip');
	});

	it('re-import shows only new or changed rows', () => {
		const files = new Map([
			['skills.csv', read('Skills.csv')],
			['positions.csv', read('Positions.csv')]
		]);
		const first = planImport(files, []);
		const all = [...first.groups.values()].flat();
		const svelte = all.find((r) => r.ok && r.entry.title === 'Svelte')!;
		const intern = all.find((r) => r.ok && r.entry.title === 'Frontend Intern')!;
		if (!svelte.ok || !intern.ok) throw new Error('fixture');
		const existing = [
			{ ...svelte.entry, organisation: null, start: null, importHash: svelte.entry.importHash },
			// Same role, different description: it comes back flagged as changed.
			{
				...intern.entry,
				start: intern.entry.start ?? null,
				organisation: 'Zoho',
				importHash: 'ffffffffffffffff'
			}
		];
		const again = planImport(files, existing);
		expect(again.unchanged).toBe(1);
		const skills = again.groups.get('skill')!;
		expect(skills.map((r) => r.ok && r.entry.title)).toEqual(['TypeScript']);
		const job = again.groups
			.get('experience')!
			.find((r) => r.ok && r.entry.title === 'Frontend Intern');
		expect(job).toMatchObject({ changed: true });
	});
});
