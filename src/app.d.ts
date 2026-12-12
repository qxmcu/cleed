// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		interface Error {
			code: string;
			errorId?: string;
		}
		interface Locals {
			requestId: string;
			csrfToken: string;
			theme: import('#lib/shared/theme.ts').Theme;
		}
	}
}

export {};
