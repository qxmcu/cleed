<!--
  Rotating cards for the right rail on feed pages (members only): a different mix of a feature
  tip, trending posts, latest news and suggested people on each visit.
  Plain text blocks, no ads, no tracking. Not fetched on phones, where the rail is hidden.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Skeleton from '../Skeleton.svelte';
	import { api } from '#lib/client/api.ts';
	import type { RailCard } from '#lib/server/content/rail.ts';

	let cards = $state<RailCard[] | null>(null);
	let failed = $state(false);
	onMount(() => {
		if (!window.matchMedia('(width >= 768px)').matches) return;
		void api<{ cards: RailCard[] }>('/rail').then((res) => {
			if (res.ok) cards = res.data.cards;
			else failed = true;
		});
	});
</script>

{#if cards === null && !failed}
	<div class="loading"><Skeleton variant="row" label="Loading suggestions" /></div>
{:else if cards}
	{#each cards as card (card.kind)}
		<section
			class="card"
			aria-label={card.kind === 'tip'
				? 'Tip'
				: card.kind === 'ship_friday'
					? 'Ship Friday'
					: card.kind === 'trending'
						? 'Trending'
						: card.kind === 'news'
							? 'Latest news'
							: 'People to follow'}
		>
			{#if card.kind === 'tip'}
				<h2>Tip</h2>
				<p>{card.text}</p>
				<a href={card.href}>Show me</a>
			{:else if card.kind === 'ship_friday'}
				<h2>Ship Friday</h2>
				{#if card.open}
					<p>Entries are open until Sunday 23:59 IST (UTC+5:30).</p>
				{:else}
					<p>Entries open Friday 00:00 IST (UTC+5:30).</p>
				{/if}
				<p class="muted">Helpful full reviews this week: {Math.min(card.helpful, 2)} of 2</p>
				<a href="/ship-friday">
					{card.lastWeek ? 'See this week and past winners' : 'How it works'}
				</a>
			{:else if card.kind === 'trending'}
				<h2>Trending this week</h2>
				<ul>
					{#each card.posts as p (p.id)}
						<li>
							<a href="/p/{p.id}/{p.slug ?? ''}">{p.title}</a>
							<span class="muted">{p.comments} comments</span>
						</li>
					{/each}
				</ul>
			{:else if card.kind === 'news'}
				<h2>Latest news</h2>
				<ul>
					{#each card.items as n (n.id)}
						<li>
							<a href="/news/{n.id}/{n.slug || 'item'}">{n.title}</a>
							<span class="muted">{n.source}</span>
						</li>
					{/each}
				</ul>
				<a href="/news">All news</a>
			{:else if card.kind === 'people'}
				<h2>Builders you might like</h2>
				<ul>
					{#each card.people as p (p.id)}
						<li>
							<span>
								<a href="/@{p.handle}">{p.name}</a> <span class="muted">@{p.handle}</span>
							</span>
							{#if p.oneLiner}<span class="one">{p.oneLiner}</span>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/each}
{/if}

<style>
	.card {
		display: grid;
		gap: var(--space-2);
		overflow-wrap: anywhere;
	}

	.card + .card {
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
	}

	h2 {
		margin: 0;
		color: var(--text);
		font-family: var(--font-body);
		font-size: var(--text-secondary);
		font-weight: 600;
		letter-spacing: 0;
	}

	p {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	ul {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-secondary);
	}

	li {
		display: grid;
		gap: 2px;
	}

	a {
		color: var(--text);
		text-decoration: none;
	}

	a:hover {
		text-decoration: underline;
	}

	.card > a {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.muted,
	.one {
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
