<!-- Empty state: title + one sentence + one action, in a hairline box. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		title: string;
		text?: string;
		action?: Snippet;
		headingLevel?: 1 | 2 | 3;
	};
	let { title, text, action, headingLevel = 2 }: Props = $props();
</script>

<section class="empty">
	<svelte:element this={`h${headingLevel}`} class="title">{title}</svelte:element>
	{#if text}<p>{text}</p>{/if}
	{#if action}<div class="action">{@render action()}</div>{/if}
</section>

<style>
	.empty {
		display: grid;
		justify-items: start;
		gap: var(--space-2);
		padding: var(--space-5);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	.title {
		margin: 0;
		font-size: var(--text-body);
		font-weight: 600;
		letter-spacing: -0.01em;
	}

	p {
		max-width: 52ch;
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.action {
		margin-top: var(--space-2);
	}
</style>
