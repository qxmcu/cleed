<script lang="ts">
	import Landing from './Landing.svelte';
	import HomeFeed from './HomeFeed.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	{#if data.view === 'landing'}
		<title>cleed. Show what you've built.</title>
		<meta name="description" content="Real feedback from builders. No ads, no clout games." />
	{/if}
</svelte:head>

{#if data.view === 'landing'}
	<Landing shipFriday={data.shipFriday} showcase={data.showcase} />
{:else}
	<HomeFeed {...data} me={{ name: data.user?.name ?? '', avatarUrl: data.user?.avatarUrl }} />
{/if}
