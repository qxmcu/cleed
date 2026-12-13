<!-- /messages: on wide screens, the right side before a chat is picked. -->
<script lang="ts">
	import { MessageCircle } from '@lucide/svelte';
</script>

<svelte:head><title>Messages · cleed.</title></svelte:head>

<div class="pick">
	<MessageCircle size={40} strokeWidth={1.5} aria-hidden="true" />
	<p>Pick a conversation, or open someone’s profile and tap Message.</p>
</div>

<style>
	.pick {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-8) var(--space-4);
		color: var(--muted);
		text-align: center;
	}

	p {
		margin: 0;
	}
</style>
