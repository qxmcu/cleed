<!-- The quoted post, build or news item inside a quote post. Tonal block, no border. -->
<script lang="ts">
	import type { QuoteData } from '#lib/shared/view-types.ts';
	import RelativeTime from './RelativeTime.svelte';

	let { quote }: { quote: QuoteData } = $props();
</script>

{#if quote.gone}
	<p class="quote gone">This post isn’t available.</p>
{:else}
	<a class="quote" href={quote.url}>
		<span class="meta">
			{#if quote.kind === 'news'}
				{quote.source}
			{:else if quote.author}
				{quote.author.name}
				{#if quote.kind === 'build'}· Build{/if}
			{/if}
			{#if quote.createdAt}· <RelativeTime at={quote.createdAt} />{/if}
		</span>
		{#if quote.title}<span class="title">{quote.title}</span>{/if}
		{#if quote.excerpt}<span class="excerpt">{quote.excerpt}</span>{/if}
	</a>
{/if}

<style>
	.quote {
		display: grid;
		gap: var(--space-1);
		margin-top: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
		color: var(--text);
		text-decoration: none;
	}

	a.quote:hover {
		background: var(--hover);
	}

	.gone {
		color: var(--muted);
	}

	.meta {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.title {
		font-weight: 600;
	}

	.excerpt {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		font-size: var(--text-secondary);
	}
</style>
