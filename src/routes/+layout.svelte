<script lang="ts">
	import '#lib/styles/fonts.css';
	import '#lib/styles/tokens.css';
	import '#lib/styles/base.css';
	import { onMount, untrack } from 'svelte';
	import { page } from '$app/state';
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import type { LayoutProps } from './$types';

	// Marks the page as interactive once Svelte has hydrated (used by the Playwright flows).
	onMount(() => {
		document.documentElement.dataset.hydrated = '';
	});

	let { children, data }: LayoutProps = $props();
	let theme = $state(untrack(() => data.theme));
	// The dev component gallery renders without the shell so it can use the full width.
	const bare = $derived(
		(page.route.id?.startsWith('/dev/') && !page.route.id.startsWith('/dev/error')) ?? false
	);
</script>

<svelte:head>
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
</svelte:head>

{#if bare}
	{@render children()}
{:else}
	<AppShell user={data.user} path={page.url.pathname} csrfToken={data.csrfToken} bind:theme>
		{@render children()}
	</AppShell>
{/if}
