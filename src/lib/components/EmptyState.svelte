<!-- Empty state: illustration + title + one sentence + one action. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Illustration, { type IllustrationName } from './Illustration.svelte';

	type Props = {
		illustration: IllustrationName;
		title: string;
		text?: string;
		action?: Snippet;
		headingLevel?: 1 | 2 | 3;
	};
	let { illustration, title, text, action, headingLevel = 2 }: Props = $props();
</script>

<section class="empty">
	<Illustration name={illustration} />
	<svelte:element this={`h${headingLevel}`} class="title">{title}</svelte:element>
	{#if text}<p>{text}</p>{/if}
	{#if action}<div class="action">{@render action()}</div>{/if}
</section>

<style>
	.empty {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		max-width: 420px;
		margin: 0 auto;
		padding: var(--space-6) var(--space-4);
		text-align: center;
	}

	.title {
		margin: var(--space-2) 0 0;
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
		color: var(--muted);
	}

	.action {
		margin-top: var(--space-2);
	}
</style>
