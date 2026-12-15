import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

// Turnstile is the only third-party origin Cleed allows (see CLAUDE.md).
const TURNSTILE = 'https://challenges.cloudflare.com';
// The direct-messages relay (workers/dm). Chats fall back to polling when it can't be reached.
const DM_SOCKET = 'wss://cleed-dm.qxmcu.workers.dev';
// Uploaded images, served by the Worker from the cookie-less media host.
const MEDIA = 'https://media.cleed.fyi';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			// Remote bindings (Workers AI) stay off locally so dev and tests need no Cloudflare login.
			adapter: adapter({ platformProxy: { remoteBindings: false } }),
			csp: {
				mode: 'nonce',
				directives: {
					'default-src': ['self'],
					'script-src': ['self', TURNSTILE],
					'style-src': ['self'],
					// One exact style attribute: SvelteKit's visually-hidden route announcer (root.svelte).
					// Hash of that attribute only; no 'unsafe-inline'. tests/e2e/csp.test.ts fails if Kit changes it.
					'style-src-attr': [
						'unsafe-hashes',
						'sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo='
					],
					// Uploaded images (media host) and GIPHY GIFs (picked in comments and chats; search runs on the server).
					'img-src': ['self', 'data:', 'blob:', MEDIA, 'https://media.giphy.com'],
					'font-src': ['self'],
					'connect-src': ['self', DM_SOCKET],
					'frame-src': [TURNSTILE],
					'worker-src': ['self'],
					'manifest-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self'],
					'frame-ancestors': ['none'],
					'upgrade-insecure-requests': true
				}
			}
		})
	],
	test: {
		include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts', 'tests/api/**/*.test.ts'],
		environment: 'node',
		globalSetup: ['tests/helpers/global-setup.ts'],
		testTimeout: 20_000,
		hookTimeout: 60_000
	}
});
