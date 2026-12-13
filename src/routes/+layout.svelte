<script lang="ts">
	import '#lib/styles/fonts.css';
	import '#lib/styles/tokens.css';
	import '#lib/styles/base.css';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import FeedRail from '#lib/components/shell/FeedRail.svelte';
	import type { LayoutProps } from './$types';

	// Marks the page as interactive once Svelte has hydrated (used by the Playwright flows).
	onMount(() => {
		document.documentElement.dataset.hydrated = '';
	});

	let { children, data }: LayoutProps = $props();
	let theme = $state(untrack(() => data.theme));
	// The dev component gallery renders without the shell so it can use the full width.
	// The right rail shows only on feed pages for members (home, a community feed, News).
	const RAIL_ROUTES = ['/', '/c/[slug]', '/news'];
	const showRail = $derived(!!data.user && RAIL_ROUTES.includes(page.route.id ?? ''));
	const wide = $derived(page.route.id?.startsWith('/admin') ?? false);
	const bare = $derived(
		(page.route.id?.startsWith('/dev/') && !page.route.id.startsWith('/dev/error')) ?? false
	);
</script>

<svelte:head>
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
</svelte:head>

{#if bare || data.appealOnly}
	{@render children()}
{:else}
	<AppShell
		user={data.user}
		path={page.url.pathname}
		csrfToken={data.csrfToken}
		bind:theme
		{showRail}
		{wide}
		rail={showRail ? railCards : undefined}
		banner={data.cooloffUntil || data.viral || data.announcement ? banner : undefined}
	>
		{@render children()}
	</AppShell>
{/if}

{#snippet railCards()}<FeedRail />{/snippet}

{#snippet banner()}
	{#if data.cooloffUntil}
		<p role="status">
			Your account is read-only until {new Date(data.cooloffUntil)
				.toISOString()
				.slice(0, 16)
				.replace('T', ' ')} UTC.
			{#if data.caseId}<a href={'/appeal/' + data.caseId}>Appeal</a>{/if}
		</p>
	{/if}
	{#if data.viral}<p role="status">Cleed is very busy.</p>{/if}
	{#if data.announcement}<p role="status">{data.announcement}</p>{/if}
{/snippet}
