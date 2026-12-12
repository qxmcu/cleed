// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Error {
			code: string;
			errorId?: string;
			/** 429: seconds until a retry is allowed. */
			retryAfter?: number;
			/** Maintenance: expected end (epoch ms). */
			until?: number;
		}
		interface Locals {
			requestId: string;
			csrfToken: string;
			theme: import('#lib/shared/theme.ts').Theme;
			/** Signed-in member, or null. Sessions arrive in Phase 2; until then always null. */
			user: import('#lib/shared/view-types.ts').ShellUser | null;
		}
	}
}

export {};
