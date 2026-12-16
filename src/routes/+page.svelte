<script lang="ts">
	import Landing from './Landing.svelte';
	import HomeFeed from './HomeFeed.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	{#if data.view === 'landing'}
		<title>cleed.</title>
		<meta
			name="description"
			content="A place to share what you're building and get feedback on it."
		/>
	{/if}
</svelte:head>

{#if data.view === 'landing'}
	<Landing shipFriday={data.shipFriday} showcase={data.showcase} />
{:else}
	<HomeFeed {...data} me={{ name: data.user?.name ?? '', avatarUrl: data.user?.avatarUrl }} />
{/if}
