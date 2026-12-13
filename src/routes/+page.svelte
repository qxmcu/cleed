<script lang="ts">
	import Landing from './Landing.svelte';
	import HomeFeed from './HomeFeed.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	{#if data.view === 'landing'}
		<title>cleed. Launch what you build. Get real feedback.</title>
		<meta
			name="description"
			content="A portfolio and community for builders. Kind by design, every decision explained."
		/>
	{/if}
</svelte:head>

{#if data.view === 'landing'}
	<Landing latest={data.latest} latestError={data.latestError} shipFriday={data.shipFriday} />
{:else}
	<HomeFeed {...data} me={{ name: data.user?.name ?? '', avatarUrl: data.user?.avatarUrl }} />
{/if}
