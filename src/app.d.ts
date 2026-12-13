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
			appeal: import('#lib/server/auth/appeal-session.ts').AppealSession | null;
			theme: import('#lib/shared/theme.ts').Theme;
			/** What the app shell shows about the signed-in member, or null. */
			user: import('#lib/shared/view-types.ts').ShellUser | null;
			/** The signed-in member as the server sees it (status, tier, prefs), or null. */
			me: import('#lib/server/auth/session.ts').SessionUser | null;
			/** A teen account deleted because the parent declined or never answered (shown once). */
			consentOutcome: 'declined' | 'expired' | null;
		}
	}
}

export {};
