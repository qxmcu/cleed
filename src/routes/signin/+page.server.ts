import { redirect } from '@sveltejs/kit';
import { safeNext } from '#lib/server/http.ts';
import { isProviderName } from '#lib/shared/providers.ts';
import type { PageServerLoad } from './$types';

const ERRORS = [
	'cancelled',
	'unverified',
	'banned',
	'signup_paused',
	'viral_mode',
	'rate_limited',
	'email_match',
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
	const position = Number(url.searchParams.get('position'));
	return {
		next,
		position: Number.isSafeInteger(position) && position > 0 ? position : null,
		error: (ERRORS as readonly string[]).includes(e ?? '') ? (e as (typeof ERRORS)[number]) : null,
		provider: isProviderName(provider) ? provider : null,
		newProvider: isProviderName(other) ? other : null
	};
};
