<!-- Load more (keyset-paginated). States: idle, loading, no more ("You're all caught up"). -->
<script lang="ts">
	import Button from './Button.svelte';

	type Props = { hasMore: boolean; loading?: boolean; error?: string | null; onmore: () => void };
	let { hasMore, loading = false, error = null, onmore }: Props = $props();
</script>

<div class="load-more">
	{#if error}
		<p class="error" role="alert">{error}</p>
		<Button onclick={onmore}>Try again</Button>
	{:else if hasMore}
		<Button {loading} onclick={onmore}>Load more</Button>
	{:else}
		<p class="done">You're all caught up</p>
	{/if}
</div>

<style>
	.load-more {
		display: grid;
		justify-items: center;
		gap: var(--space-2);
		padding: var(--space-5) 0;
	}

	.done,
	.error {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.error {
		color: var(--danger-text);
	}
</style>
