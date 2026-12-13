<!--
  News card. Tier A (Read in Cleed's reader) or Tier B (Read at source). States: unread, read,
  "Why you see this" open (shows the matching interest + "Less like this").
-->
<script lang="ts">
	import { Bookmark, BookmarkCheck, MessageSquare, Info, ExternalLink } from '@lucide/svelte';
	import type { NewsCardData } from '#lib/shared/view-types.ts';
	import Avatar from './Avatar.svelte';
	import RelativeTime from './RelativeTime.svelte';
	import Button from './Button.svelte';

	type Props = { item: NewsCardData; onaction?: (a: 'bookmark' | 'less' | 'discuss') => void };
	let { item, onaction }: Props = $props();
	let whyOpen = $state(false);
</script>

<article class="news" class:read={item.read} aria-labelledby="news-{item.id}">
	<header class="meta">
		<Avatar name={item.source} size={24} decorative />
		<span class="source">{item.source}</span>
		<span>· <RelativeTime at={item.publishedAt} /></span>
		{#if !item.read}<span class="unread"><span class="visually-hidden">Unread</span></span>{/if}
	</header>
	<h3 id="news-{item.id}"><a href={item.url}>{item.title}</a></h3>
	{#if item.tier === 'A' && item.excerpt}
		<p class="excerpt">{item.excerpt}</p>
	{:else if item.brief}
		<div class="brief">
			<span class="brief-label">AI summary</span>
			<p>{item.brief}</p>
		</div>
	{/if}
	{#if item.topics.length}
		<ul class="topics" aria-label="Topics">
			{#each item.topics as t (t)}<li>{t}</li>{/each}
		</ul>
	{/if}
	<footer class="actions">
		{#if item.tier === 'A'}
			<Button size="sm" href={item.url}>Read</Button>
		{:else}
			<a class="ext" href={item.sourceUrl} target="_blank" rel="noopener nofollow ugc">
				Read at source <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
			</a>
		{/if}
		<Button size="sm" variant="ghost" onclick={() => onaction?.('discuss')}>
			{#snippet icon()}<MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
			Discuss ({item.discussionCount})
		</Button>
		<span class="spacer"></span>
		<button
			type="button"
			class="icon"
			aria-label={item.bookmarked ? 'Remove bookmark' : 'Bookmark'}
			aria-pressed={item.bookmarked ?? false}
			onclick={() => onaction?.('bookmark')}
		>
			{#if item.bookmarked}<BookmarkCheck size={20} strokeWidth={1.5} />{:else}<Bookmark
					size={20}
					strokeWidth={1.5}
				/>{/if}
		</button>
		{#if item.whyInterest}
			<button
				type="button"
				class="icon"
				aria-label="Why you see this"
				aria-expanded={whyOpen}
				aria-controls="why-{item.id}"
				onclick={() => (whyOpen = !whyOpen)}
			>
				<Info size={20} strokeWidth={1.5} />
			</button>
		{/if}
	</footer>
	{#if whyOpen && item.whyInterest}
		<div class="why" id="why-{item.id}">
			<p>You follow <strong>{item.whyInterest}</strong>.</p>
			<Button size="sm" variant="ghost" onclick={() => onaction?.('less')}>Less like this</Button>
		</div>
	{/if}
</article>

<style>
	.news {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.meta {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.source {
		color: var(--dusty-blue-text);
		font-weight: 600;
	}

	.unread {
		width: 8px;
		height: 8px;
		margin-left: auto;
		border-radius: var(--radius-full);
		background: var(--terracotta);
	}

	h3 {
		margin: 0;
		font-size: var(--text-small-heading);
		line-height: var(--leading-heading);
	}

	h3 a {
		color: var(--paper);
		text-decoration: none;
	}

	h3 a:hover {
		text-decoration: underline;
	}

	.read h3 a {
		color: var(--muted);
	}

	.excerpt {
		margin: 0;
		color: var(--muted);
	}

	.brief {
		padding: var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
		font-size: var(--text-secondary);
	}

	.brief p {
		margin: var(--space-1) 0 0;
		color: var(--muted);
	}

	.brief-label {
		color: var(--ochre-text);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.topics {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.topics li {
		padding: 2px var(--space-2);
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.spacer {
		flex: 1;
	}

	.ext {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 36px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-caption);
		font-weight: 500;
		text-decoration: none;
	}

	.ext:hover {
		background: var(--hover);
	}

	.ext:active {
		background: var(--pressed);
	}

	.icon {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.icon:hover,
	.icon[aria-expanded='true'] {
		background: var(--hover);
		color: var(--paper);
	}

	.icon[aria-pressed='true'] {
		color: var(--ochre-text);
	}

	.why {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
		font-size: var(--text-secondary);
	}

	.why p {
		margin: 0;
	}
</style>
