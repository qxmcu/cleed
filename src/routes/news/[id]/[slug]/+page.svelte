<!--
  News item page (build-spec › Screens › News). Tier A: full text in Cleed's reader with the
  source and licence credited at the top. Tier B: headline, feed excerpt, the AI brief labelled
  "AI summary — can be wrong" and a big Read at source button. Both list the Cleed discussions
  about the item and a Discuss button. A failing source shows the last version fetched.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { ExternalLink, MessageSquare } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { markRead } from '#lib/client/news-reads.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const item = $derived(data.item);
	const paragraphs = $derived((item.body ?? '').split(/\n{2,}/).filter(Boolean));
	const discussHref = $derived(
		data.signedIn
			? `/new?type=discussion&news=${item.id}`
			: `/signin?next=${encodeURIComponent(`/new?type=discussion&news=${item.id}`)}`
	);
	const description = $derived((item.brief ?? item.excerpt ?? item.title).slice(0, 160));
	onMount(() => markRead(item.id, item.topicIds ?? [], data.learn));
</script>

<svelte:head>
	<title>{item.title} · News · cleed.</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={item.url} />
	<meta property="og:title" content={item.title} />
	<meta property="og:description" content={description} />
	<meta property="og:type" content="article" />
</svelte:head>

<article class="item" aria-labelledby="item-h">
	<header class="head">
		<p class="meta">
			<span class="source">{item.source}</span> · <RelativeTime at={item.publishedAt} />
		</p>
		<h1 id="item-h">{item.title}</h1>
		{#if item.topics.length}
			<ul class="topics" aria-label="Topics">
				{#each item.topics as t (t)}<li>{t}</li>{/each}
			</ul>
		{/if}
	</header>

	{#if item.sourceFailing}
		<p class="stale" role="status">
			This source isn’t updating right now. You’re seeing the last version we fetched.
		</p>
	{/if}

	{#if item.tier === 'A'}
		<p class="credit">
			Source: <strong>{item.credit ?? item.source}</strong>. {item.licence}
			<a href={item.sourceUrl} target="_blank" rel="noopener nofollow">Original</a>
		</p>
		<div class="reader">
			{#if paragraphs.length}
				{#each paragraphs as p, i (i)}<p>{p}</p>{/each}
			{:else if item.excerpt}
				<p>{item.excerpt}</p>
			{/if}
		</div>
		<div class="actions">
			<Button variant="primary" href={discussHref}>
				{#snippet icon()}<MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
				Discuss
			</Button>
		</div>
	{:else}
		{#if item.excerpt}<p class="excerpt">{item.excerpt}</p>{/if}
		{#if item.brief}
			<div class="brief">
				<span class="brief-label">AI summary — can be wrong</span>
				<p>{item.brief}</p>
			</div>
		{/if}
		<div class="actions">
			<a class="read-source" href={item.sourceUrl} target="_blank" rel="noopener nofollow">
				Read at source <ExternalLink size={18} strokeWidth={1.5} aria-hidden="true" />
			</a>
			<Button href={discussHref}>
				{#snippet icon()}<MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
				Discuss
			</Button>
		</div>
	{/if}
	<p class="notice">AI summaries can be wrong; read the original.</p>

	<section class="discussions" aria-labelledby="disc-h">
		<h2 id="disc-h">Discussions on Cleed ({item.discussionCount})</h2>
		{#if data.discussions.length}
			<ul>
				{#each data.discussions as d (d.id)}
					<li>
						<a href={d.url}>
							<strong>{d.title}</strong>
							<span class="muted">
								{d.author} · <RelativeTime at={d.createdAt} /> · {d.comments}
								{d.comments === 1 ? 'comment' : 'comments'}
							</span>
						</a>
					</li>
				{/each}
			</ul>
		{:else}
			<EmptyState
				headingLevel={3}
				illustration="empty-feed"
				title="No discussions yet"
				text="Be the first to start one."
			/>
		{/if}
	</section>
</article>

<style>
	.item {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		max-width: 72ch;
	}

	.head {
		display: grid;
		gap: var(--space-2);
	}

	.meta {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.source {
		color: var(--dusty-blue-text);
		font-weight: 600;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		line-height: var(--leading-heading);
		overflow-wrap: anywhere;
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

	.stale {
		margin: 0;
		padding: var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
		color: var(--ochre-text);
		font-size: var(--text-secondary);
	}

	.credit {
		margin: 0;
		padding: var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
		font-size: var(--text-secondary);
	}

	.credit a {
		color: var(--dusty-blue-text);
	}

	.reader p {
		margin: 0 0 var(--space-3);
		line-height: var(--leading-body);
		overflow-wrap: anywhere;
	}

	.excerpt {
		margin: 0;
		color: var(--muted);
	}

	.brief {
		padding: var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
	}

	.brief p {
		margin: var(--space-1) 0 0;
	}

	.brief-label {
		color: var(--ochre-text);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.read-source {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-5);
		border-radius: var(--radius-button);
		background: var(--terracotta);
		color: var(--on-terracotta);
		font-weight: 600;
		text-decoration: none;
	}

	.read-source:hover {
		background: var(--terracotta-pressed);
	}

	.notice {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.discussions {
		display: grid;
		gap: var(--space-3);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	.discussions ul {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.discussions a {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--paper);
		text-decoration: none;
	}

	.discussions a:hover {
		background: var(--hover);
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
