// Sign-in providers in the order the sign-in page lists them (build-spec › Sign in).
export const PROVIDER_ORDER = ['github', 'google', 'discord', 'gitlab'] as const;
export type Provider = (typeof PROVIDER_ORDER)[number];
export const PROVIDER_LABELS: Record<Provider, string> = {
	github: 'GitHub',
	google: 'Google',
	discord: 'Discord',
	gitlab: 'GitLab'
};
export const isProviderName = (v: string | null | undefined): v is Provider =>
	(PROVIDER_ORDER as readonly string[]).includes(v ?? '');
