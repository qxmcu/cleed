// Image checks for /api/upload: magic bytes and dimensions read from the header only
// (no decoding, so it stays inside the 10 ms CPU budget).
export type ImageInfo = {
	mime: 'image/webp' | 'image/png' | 'image/jpeg' | 'image/gif';
	ext: 'webp' | 'png' | 'jpg' | 'gif';
	width: number;
	height: number;
};
export const MAX_UPLOAD_BYTES = 200 * 1024;
const MAX_SIDE = 8192;

const u16be = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u16le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8);
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const u32be = (b: Uint8Array, i: number) =>
	((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

/** GIFs are accepted only where the caller allows them (GIF uploads for comments and chat). */
export function sniffImage(b: Uint8Array, opts: { gif?: boolean } = {}): ImageInfo | null {
	let info: ImageInfo | null = null;
	if (
		opts.gif &&
		b.length >= 10 &&
		(ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')
	) {
		info = { mime: 'image/gif', ext: 'gif', width: u16le(b, 6), height: u16le(b, 8) };
	} else if (
		b.length >= 24 &&
		b[0] === 0x89 &&
		ascii(b, 1, 3) === 'PNG' &&
		b[4] === 0x0d &&
		b[5] === 0x0a &&
		b[6] === 0x1a &&
		b[7] === 0x0a &&
		ascii(b, 12, 4) === 'IHDR'
	) {
		info = { mime: 'image/png', ext: 'png', width: u32be(b, 16), height: u32be(b, 20) };
	} else if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') {
		const chunk = ascii(b, 12, 4);
		if (chunk === 'VP8X')
			info = { mime: 'image/webp', ext: 'webp', width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
		else if (chunk === 'VP8L' && b[20] === 0x2f) {
			const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
			info = {
				mime: 'image/webp',
				ext: 'webp',
				width: (bits & 0x3fff) + 1,
				height: ((bits >> 14) & 0x3fff) + 1
			};
		} else if (chunk === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
			info = {
				mime: 'image/webp',
				ext: 'webp',
				width: u16le(b, 26) & 0x3fff,
				height: u16le(b, 28) & 0x3fff
			};
		}
	} else if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
		let i = 2;
		while (i + 9 < b.length) {
			if (b[i] !== 0xff) return null;
			const marker = b[i + 1]!;
			if (
				marker === 0xd8 ||
				(marker >= 0xd0 && marker <= 0xd7) ||
				marker === 0x01 ||
				marker === 0xff
			) {
				i += marker === 0xff ? 1 : 2;
				continue;
			}
			const len = u16be(b, i + 2);
			if (
				marker >= 0xc0 &&
				marker <= 0xcf &&
				marker !== 0xc4 &&
				marker !== 0xc8 &&
				marker !== 0xcc
			) {
				info = { mime: 'image/jpeg', ext: 'jpg', height: u16be(b, i + 5), width: u16be(b, i + 7) };
				break;
			}
			if (len < 2) return null;
			i += 2 + len;
		}
	}
	if (!info || info.width < 1 || info.height < 1 || info.width > MAX_SIDE || info.height > MAX_SIDE)
		return null;
	return info;
}
