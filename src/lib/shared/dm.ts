// Direct messages: limits and fixed texts shared by the server and the browser.
export const DM_PAGE = 25;
export const DM_TEXT_MAX = 2000;
export const DM_EDIT_WINDOW_MS = 10 * 60_000;
export const DM_REQUESTS_PER_DAY = 5;
/** Messages before a reported one copied into the report so moderators see the context. */
export const DM_REPORT_CONTEXT = 10;
export const DM_RETENTION_MS = 30 * 86_400_000;
export const TRUSTED_MAX = 10;
export const TRUSTED_INVITE_TTL_MS = 24 * 3_600_000;
export const TRUSTED_PARENT_TTL_MS = 7 * 86_400_000;
export const DM_NEW_ACCOUNT_MS = 7 * 86_400_000;

/** The six reactions a message can get (one per person). */
export const DM_REACTIONS = ['👍', '❤️', '😂', '😮', '🙏', '🔥'] as const;

/** Shown at the top of every new conversation that includes someone under 18. */
export const TEEN_SAFETY_NOTICE =
	'Never share your address, school or photos with people you don’t know. Tell a trusted adult. Report anything that feels wrong.';

/** The permanent banner in a Trusted colleague chat between a teen and an adult. */
export const MIXED_SAFETY_BANNER =
	'Trusted colleague chat. Photos are off, links show as previews only, and messages are checked for safety. Never move to another app, keep secrets, or meet up. Report anything that feels wrong.';

export type DmFolder = 'inbox' | 'requests';
export type DmTeen = 'none' | 'teen' | 'mixed';

/** What the composer may send in a conversation. */
export function dmAllows(teen: DmTeen, uploadsEnabled: boolean, giphyEnabled = false) {
	return {
		photos: uploadsEnabled && teen === 'none',
		/** GIFs (the Cleed GIF set, or GIPHY rated G in chats with under-18s) work in every chat. */
		gifs: uploadsEnabled || giphyEnabled,
		/** GIPHY search is on (GIPHY_API_KEY set). */
		giphy: giphyEnabled,
		/** The Cleed GIF set (needs uploads). */
		library: uploadsEnabled,
		/** Teen ↔ teen: links are off. Teen ↔ adult: links show only as safe previews. */
		links: teen !== 'teen',
		linkPreviewOnly: teen === 'mixed'
	};
}

export const URL_PATTERN = /\bhttps?:\/\/[^\s<>"']+|\bwww\.[^\s<>"']+/i;
