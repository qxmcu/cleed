import { describe, expect, it } from 'vitest';
import { crc32, zip } from './zip.ts';

describe('zip', () => {
	it('computes the standard CRC-32', () => {
		expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926');
	});

	it('writes local headers, a central directory and the end record', async () => {
		const blob = zip([
			{ name: 'a.json', text: '{"a":1}' },
			{ name: 'posts/b.md', text: '# Hi' }
		]);
		const bytes = new Uint8Array(await blob.arrayBuffer());
		const v = new DataView(bytes.buffer);
		expect(v.getUint32(0, true)).toBe(0x04034b50);
		const end = bytes.length - 22;
		expect(v.getUint32(end, true)).toBe(0x06054b50);
		expect(v.getUint16(end + 10, true)).toBe(2);
		const dir = v.getUint32(end + 16, true);
		expect(v.getUint32(dir, true)).toBe(0x02014b50);
	});
});
