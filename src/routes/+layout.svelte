<script lang="ts">
	import '#lib/styles/fonts.css';
	import '#lib/styles/tokens.css';
	import '#lib/styles/base.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import FeedRail from '#lib/components/shell/FeedRail.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Button from '#lib/components/Button.svelte';
	import { istDateTime } from '#lib/shared/format.ts';
	import { syncPush } from '#lib/client/push.ts';
	import PolicyUpdateDialog from '#lib/components/legal/PolicyUpdateDialog.svelte';
	import { api } from '#lib/client/api.ts';
	import type { LayoutProps } from './$types';

	// Marks the page as interactive once Svelte has hydrated (used by the Playwright flows).
	onMount(() => {
		document.documentElement.dataset.hydrated = '';
		// Pick up a push subscription the browser replaced since the last visit.
		if (data.user) void syncPush().catch(() => undefined);
	});

	let { children, data }: LayoutProps = $props();
	// The dev component gallery renders without the shell so it can use the full width.
	// The right rail shows only on feed pages for members (home, a community feed, News).
	const RAIL_ROUTES = ['/', '/c/[slug]', '/news'];
	const showRail = $derived(!!data.user && RAIL_ROUTES.includes(page.route.id ?? ''));
	// Onboarding keeps the member in the flow: no navigation, search, banners or footer.
	const focused = $derived(page.route.id?.startsWith('/onboarding') ?? false);
	const wide = $derived(
		(page.route.id?.startsWith('/admin') || page.route.id?.startsWith('/messages')) ?? false
	);
	let rulesDismissed = $state(false);
	const rulesReminder = $derived(data.rulesReminder && !rulesDismissed);
	const hasBanner = $derived(
		!!(
			data.cooloffUntil ||
			data.viral ||
			data.announcement ||
			data.teenPending ||
			data.consentOutcome ||
			rulesReminder
		)
	);
	async function dismissRules() {
		rulesDismissed = true;
		await api('/me/rules-reminder/seen', { body: {} });
	}
	// One canonical URL per page on the public origin (cleed.fyi). These routes set their own.
	const OWN_CANONICAL = new Set([
		'/c',
		'/c/[slug]',
		'/news',
		'/news/for-you',
		'/news/[id]/[slug]',
		'/about'
	]);
	const canonical = $derived(
		OWN_CANONICAL.has(page.route.id ?? '') ? null : data.origin + page.url.pathname
	);
	const bare = $derived(
		(page.route.id?.startsWith('/dev/') && !page.route.id.startsWith('/dev/error')) ?? false
	);
</script>

<svelte:head>
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
	<meta property="og:site_name" content="cleed." />
	<meta name="twitter:card" content="summary_large_image" />
	{#if canonical}
		<link rel="canonical" href={canonical} />
		<meta property="og:url" content={canonical} />
		<meta property="og:image" content={data.origin + '/og.png'} />
		<meta property="og:image:width" content="2400" />
		<meta property="og:image:height" content="1260" />
		<meta
			property="og:image:alt"
			content="cleed. Share what you're building. Get real feedback on it."
		/>
	{/if}
</svelte:head>

{#if bare || data.appealOnly}
	{@render children()}
{:else}
	<AppShell
		user={data.user}
		path={page.url.pathname}
		csrfToken={data.csrfToken}
		nav={data.nav}
		{showRail}
		{wide}
		{focused}
		rail={showRail ? railCards : undefined}
		banner={hasBanner ? banner : undefined}
	>
		{@render children()}
	</AppShell>
	{#if data.policyUpdate}<PolicyUpdateDialog pages={data.policyUpdate.pages} />{/if}
{/if}

{#snippet railCards()}<FeedRail />{/snippet}

{#snippet banner()}
	{#if data.consentOutcome}
		<Banner kind="restricted">
			Your account wasn't approved, so it and its data were deleted. You can read everything without
			an account.
		</Banner>
	{/if}
	{#if data.teenPending}
		<Banner kind="teen_pending">
			Waiting for your parent or guardian to approve your account. Until then you can read
			everything but can't post.
			{#snippet actions()}<Button size="sm" href="/consent/waiting">Details</Button>{/snippet}
		</Banner>
	{/if}
	{#if rulesReminder}
		<Banner kind="terms" ondismiss={dismissRules}>
			A reminder of Cleed's rules: read the <a href="/legal/guidelines">Community Guidelines</a>
			and <a href="/legal/moderation">how moderation works</a>. Breaking them can lead to a warning,
			a mute, a suspension or a ban, and every decision can be appealed.
		</Banner>
	{/if}
	{#if data.cooloffUntil}
		<p role="status">
			Your account is read-only until {istDateTime(data.cooloffUntil)}.
			{#if data.caseId}<a href={'/appeal/' + data.caseId}>Appeal</a>{/if}
		</p>
	{/if}
	{#if data.viral}<p role="status">Cleed is very busy.</p>{/if}
	{#if data.announcement}<p role="status">{data.announcement}</p>{/if}
{/snippet}
