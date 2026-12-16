import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import type { RequestHandler } from './$types';

// Development and tests only: a stand-in for Cloudflare's Turnstile script with the same
// render/reset/remove calls. Its token is "ok", which the stub siteverify accepts. Tests block
// this URL to act out an ad blocker. 404 outside local development.
const SCRIPT = `(() => {
	let n = 0;
	const widgets = {};
	const issue = (opts) => setTimeout(() => opts.callback && opts.callback('ok'), 50);
	window.turnstile = {
		render(el, opts) {
			const id = 'w' + ++n;
			widgets[id] = opts;
			issue(opts);
			return id;
		},
		// Like the real widget, a reset runs the check again and hands over a fresh token.
		reset(id) {
			if (widgets[id]) issue(widgets[id]);
		},
		remove(id) {
			delete widgets[id];
		}
	};
})();
`;

export const GET: RequestHandler = () => {
	if (env.APP_ENV !== 'development')
		error(404, { message: 'This page wandered off.', code: 'not_found' });
	return new Response(SCRIPT, {
		headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }
	});
};
