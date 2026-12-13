// GIPHY search for the GIF picker (docs/last-minute-add-ons.md, items 8–9). Search runs on the
// server with GIPHY_API_KEY, so the browser never talks to GIPHY's API and sends no account
// data; only the search words go out. GIF images load from media.giphy.com (allowed in the CSP
// img-src for that alone). Ratings: under-18 members and chats with under-18s get G only;
// adults get up to PG-13. A GIF's rating is checked again when it is posted, so a GIF id typed
// in by hand can't get past the filter. Tenor isn't used: Google closed its API in 2026.
import { outboundFetch } from '../outbound.ts';
import { ApiError } from '../errors.ts';

const API = 'https://api.giphy.com/v1/gifs';
export const GIPHY_PAGE = 24;
const RATINGS = ['g', 'pg', 'pg-13'] as const;
export type GiphyRating = 'g' | 'pg-13';
export const GIPHY_KEY = /^giphy:([A-Za-z0-9]{5,40})$/;

export const giphyEnabled = (env: Env) => !!env.GIPHY_API_KEY;

/** The image address Cleed shows for a GIPHY id (the 200 px wide WebP rendition). */
export const giphyUrl = (id: string) => `https://media.giphy.com/media/${id}/200w.webp`;

type GiphyGif = {
	id: string;
	title?: string;
	rating?: string;
	images?: { fixed_width?: { width?: string; height?: string } };
};

const toItem = (g: GiphyGif) => ({
	key: `giphy:${g.id}`,
	title: (g.title ?? '').trim().slice(0, 80) || 'GIF',
	url: giphyUrl(g.id),
	width: Number(g.images?.fixed_width?.width) || 200,
	height: Number(g.images?.fixed_width?.height) || 200
});

export async function searchGiphy(
	env: Env,
	opts: { q: string; offset: number; rating: GiphyRating }
) {
	if (!env.GIPHY_API_KEY) throw new ApiError(503, 'giphy_off', 'GIF search isn’t set up yet.');
	const q = opts.q.trim().slice(0, 50);
	const offset = Math.max(0, Math.min(4_975, Math.floor(opts.offset) || 0));
	const params = new URLSearchParams({
		api_key: env.GIPHY_API_KEY,
		limit: String(GIPHY_PAGE),
		offset: String(offset),
		rating: opts.rating,
		bundle: 'messaging_non_clips'
	});
	if (q) params.set('q', q);
	const res = await outboundFetch(
		env,
		`${API}/${q ? 'search' : 'trending'}?${params}`,
		{},
		3000
	).catch(() => null);
	if (!res?.ok) throw new ApiError(502, 'giphy_unavailable', 'GIF search isn’t working right now.');
	const body = (await res.json()) as { data?: GiphyGif[]; pagination?: { total_count?: number } };
	const items = (body.data ?? []).filter((g) => /^[A-Za-z0-9]{5,40}$/.test(g.id)).map(toItem);
	const total = body.pagination?.total_count ?? 0;
	return {
		items,
		nextCursor:
			items.length === GIPHY_PAGE && offset + GIPHY_PAGE < total
				? String(offset + GIPHY_PAGE)
				: null
	};
}

/** Checks a GIPHY GIF exists and is within the rating; returns its title, or throws. */
export async function verifyGiphy(env: Env, key: string, max: GiphyRating) {
	const id = GIPHY_KEY.exec(key)?.[1];
	if (!id || !env.GIPHY_API_KEY) throw new ApiError(400, 'gif_unavailable', 'Pick another GIF.');
	const res = await outboundFetch(
		env,
		`${API}/${id}?${new URLSearchParams({ api_key: env.GIPHY_API_KEY })}`,
		{},
		3000
	).catch(() => null);
	if (!res?.ok) throw new ApiError(400, 'gif_unavailable', 'Pick another GIF.');
	const g = ((await res.json()) as { data?: GiphyGif }).data;
	const rating = (g?.rating ?? '').toLowerCase();
	const allowed = max === 'g' ? ['g'] : (RATINGS as readonly string[]);
	if (!g || g.id !== id || !allowed.includes(rating))
		throw new ApiError(400, 'gif_rating', 'That GIF isn’t available here. Pick another one.');
	return toItem(g);
}
