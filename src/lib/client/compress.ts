// Browser-side image compression for uploads (build-spec › Editor: "compressed in the browser to
// WebP ≤ 200 KB"). Heavy image work stays in the browser so the Worker only checks bytes.
export const MAX_BYTES = 200 * 1024;
const MAX_SIDE = 2048;

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Resolves to a WebP (or JPEG) blob of at most 200 KB, or rejects when it can't get there. */
export async function compressImage(file: Blob): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('canvas');
	// Some browsers silently fall back to PNG for WebP; use JPEG there.
	const probe = await toBlob(
		Object.assign(document.createElement('canvas'), { width: 1, height: 1 }),
		'image/webp',
		0.8
	);
	const type = probe?.type === 'image/webp' ? 'image/webp' : 'image/jpeg';

	for (let round = 0; round < 6; round++) {
		canvas.width = Math.max(1, Math.round(bitmap.width * scale));
		canvas.height = Math.max(1, Math.round(bitmap.height * scale));
		ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		for (const q of [0.85, 0.72, 0.6, 0.48]) {
			const blob = await toBlob(canvas, type, q);
			if (blob && blob.size <= MAX_BYTES) {
				bitmap.close();
				return blob;
			}
		}
		scale *= 0.75;
	}
	bitmap.close();
	throw new Error('too_large');
}

/** Centre-crops an image to a square of `size` px (Build discovery logos) and compresses it. */
export async function squareLogo(file: Blob, size: number): Promise<Blob> {
	const bitmap = await createImageBitmap(file);
	const side = Math.min(bitmap.width, bitmap.height);
	const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('canvas');
	ctx.drawImage(
		bitmap,
		(bitmap.width - side) / 2,
		(bitmap.height - side) / 2,
		side,
		side,
		0,
		0,
		size,
		size
	);
	bitmap.close();
	for (const type of ['image/webp', 'image/jpeg']) {
		for (const q of [0.85, 0.7, 0.55]) {
			const blob = await toBlob(canvas, type, q);
			if (blob && blob.type === type && blob.size <= MAX_BYTES) return blob;
		}
	}
	throw new Error('too_large');
}
