// ULIDs: 48-bit millisecond timestamp + 80 random bits, Crockford base32.
// Sortable by creation time, so they double as keyset cursors.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function ulid(
	time: number = Date.now(),
	random: (bytes: Uint8Array<ArrayBuffer>) => void = fillRandom
): string {
	if (!Number.isInteger(time) || time < 0 || time > 2 ** 48 - 1) {
		throw new RangeError('ULID time must be a 48-bit non-negative integer');
	}
	let t = time;
	let timePart = '';
	for (let i = 0; i < 10; i++) {
		timePart = ALPHABET[t % 32] + timePart;
		t = Math.floor(t / 32);
	}
	const bytes = new Uint8Array(10);
	random(bytes);
	// 80 random bits → 16 base32 characters, 5 bits at a time
	let randomPart = '';
	let buffer = 0;
	let bits = 0;
	for (const byte of bytes) {
		buffer = (buffer << 8) | byte;
		bits += 8;
		while (bits >= 5) {
			bits -= 5;
			randomPart += ALPHABET[(buffer >> bits) & 31];
		}
		buffer &= (1 << bits) - 1;
	}
	return timePart + randomPart;
}

export function ulidTime(id: string): number {
	let t = 0;
	for (const ch of id.slice(0, 10)) {
		const v = ALPHABET.indexOf(ch);
		if (v < 0) throw new Error('Invalid ULID');
		t = t * 32 + v;
	}
	return t;
}

function fillRandom(bytes: Uint8Array<ArrayBuffer>) {
	crypto.getRandomValues(bytes);
}
