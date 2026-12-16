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
			<span class="dword">Discuss (</span>{item.discussionCount}<span class="dword">)</span>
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
		min-width: 0;
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}

	.meta {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.source {
		color: var(--text);
		font-weight: 550;
	}

	.unread {
		width: 6px;
		height: 6px;
		margin-left: auto;
		background: var(--accent);
	}

	h3 {
		margin: 0;
		font-size: var(--text-small-heading);
		line-height: var(--leading-heading);
	}

	h3 a {
		color: var(--text);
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
		padding: 0 0 0 var(--space-3);
		border-left: 2px solid var(--rule-strong);
		font-size: var(--text-secondary);
	}

	.brief p {
		margin: 2px 0 0;
		color: var(--muted);
	}

	.brief-label {
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 550;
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
		padding: 0 6px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-caption);
		line-height: 18px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1);
	}

	/* Narrow phones: the Discuss button shows its icon and count; the word stays for screen readers. */
	@media (width < 420px) {
		.dword {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}

	.spacer {
		flex: 1;
	}

	.ext {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		color: var(--text);
		font-size: var(--text-secondary);
		font-weight: 550;
		text-decoration: none;
	}

	.ext :global(svg) {
		color: var(--muted);
	}

	.ext:hover {
		border-color: var(--muted);
	}

	.ext:active {
		background: var(--pressed);
	}

	.icon {
		display: grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.icon:hover,
	.icon[aria-expanded='true'] {
		background: var(--hover);
		color: var(--text);
	}

	.icon[aria-pressed='true'] {
		color: var(--muted);
	}

	.why {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.why p {
		margin: 0;
	}

	@media (pointer: coarse) {
		.ext {
			min-height: var(--tap);
		}

		.icon {
			width: var(--tap);
			height: var(--tap);
		}
	}
</style>
