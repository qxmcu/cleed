<!-- Offline: a slim bar. Buttons marked needsNetwork are disabled meanwhile. Reconnects itself. -->
<script lang="ts">
	import { WifiOff } from '@lucide/svelte';
	import { network, watchNetwork } from './network.svelte.ts';

	$effect(() => watchNetwork());
</script>

<div class="offline" role="status" aria-live="polite">
	{#if !network.online}
		<p>
			<WifiOff size={16} strokeWidth={1.5} aria-hidden="true" /> You're offline. Your draft is saved.
		</p>
	{/if}
</div>

<style>
	.offline p {
		position: sticky;
		top: var(--topbar-height);
		z-index: var(--z-sticky);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-2) var(--space-4);
		background: var(--raised);
		color: var(--paper);
		font-size: var(--text-caption);
	}
</style>
