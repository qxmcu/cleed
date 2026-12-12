import { env } from 'cloudflare:workers';
import { redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/server/http.ts';
import { isProviderName } from '#lib/shared/providers.ts';
import type { PageServerLoad } from './$types';

const ERRORS = [
	'cancelled',
	'unverified',
	'banned',
	'rate_limited',
	'email_match',
	'turnstile',
	'state',
	'provider',
	'expired'
] as const;

export const load: PageServerLoad = ({ url, locals }) => {
	const next = safeNext(url.searchParams.get('next'));
	if (locals.me)
		redirect(
			303,
			locals.me.status === 'onboarding'
				? `/onboarding/${Math.min(locals.me.onboardingStep, 5)}`
				: next
		);
	const e = url.searchParams.get('error');
	const provider = url.searchParams.get('provider');
	const other = url.searchParams.get('new');
	return {
		next,
		error: (ERRORS as readonly string[]).includes(e ?? '') ? (e as (typeof ERRORS)[number]) : null,
		provider: isProviderName(provider) ? provider : null,
		newProvider: isProviderName(other) ? other : null,
		turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
		// Without a site key (local dev and tests) the form sends a token the stub accepts.
		devToken: !env.TURNSTILE_SITE_KEY && env.APP_ENV === 'development'
	};
};
