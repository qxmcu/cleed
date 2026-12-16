<!--
  Build discovery, Cleed's product leaderboard: builds members have posted on Cleed. Boards for
  today, this week and this month (IST, UTC+5:30), all time, and the newest listings, ranked by
  upvotes, with each listing's AI estimate beside it. Members
  upvote once per build; clicking a listing opens the build. States: loading more, empty,
  error, signed out (read-only, sign in to upvote or list).
-->
<script lang="ts">
	import { ChevronUp } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { DISCOVER_PERIODS } from '#lib/shared/discover.ts';
	import type { DiscoverItem } from '#lib/server/content/discover.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let extra = $state<DiscoverItem[]>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let loadError = $state<string | null>(null);
	let votes = $state<Record<string, { upvoted: boolean; upvotes: number }>>({});

	$effect(() => {
		// A new period (or a fresh load) starts the list again.
		extra = [];
		cursor = data.list?.nextCursor ?? null;
		votes = {};
	});

	const items = $derived([...(data.list?.items ?? []), ...extra]);
	const tabs = DISCOVER_PERIODS.map(([id, label]) => ({
		id,
		label,
		href: id === 'today' ? '/discover' : `/discover?period=${id}`
	}));

	async function more() {
		if (!cursor) return;
		loading = true;
		loadError = null;
		const res = await api<{ items: DiscoverItem[]; nextCursor: string | null }>(
			`/discover?period=${data.period}&cursor=${encodeURIComponent(cursor)}`
		);
		loading = false;
		if (!res.ok) return void (loadError = res.message);
		extra = [...extra, ...res.data.items];
		cursor = res.data.nextCursor;
	}

	async function upvote(item: DiscoverItem) {
		const now = votes[item.id] ?? { upvoted: item.upvoted, upvotes: item.upvotes };
		const on = !now.upvoted;
		votes[item.id] = { upvoted: on, upvotes: Math.max(0, now.upvotes + (on ? 1 : -1)) };
		const res = await api<{ upvoted: boolean; upvotes: number }>(`/discover/${item.id}/upvote`, {
			method: 'PUT',
			body: { on }
		});
		if (!res.ok) {
			votes[item.id] = now;
			return void toast('error', res.message);
		}
		votes[item.id] = res.data;
	}
</script>

<svelte:head><title>Discover builds · cleed.</title></svelte:head>

<div class="discover">
	<header>
		<div>
			<h1>Discover builds</h1>
			<p class="muted">
				Builds from the Cleed community, ranked by upvotes. The AI estimate beside each one is a
				guess from its listing and never changes the rank.
			</p>
		</div>
		{#if data.signedIn}
			<Button variant="primary" href="/discover/new">List your build</Button>
		{:else}
			<Button variant="primary" href="/signin?next=/discover">Sign in to list a build</Button>
		{/if}
	</header>

	<Tabs label="Leaderboard" {tabs} active={data.period} />

	{#if data.failed || !data.list}
		<EmptyState
			title="Couldn’t load builds"
			text="Something went wrong on our side. Try again in a moment."
		>
			{#snippet action()}<Button href="/discover">Try again</Button>{/snippet}
		</EmptyState>
	{:else if !items.length}
		<EmptyState
			title={data.period === 'all' || data.period === 'new'
				? 'No builds listed yet.'
				: 'No builds listed in this period yet.'}
			text="Post a build, then list it here so people can find it."
		/>
	{:else}
		<ol class="list" aria-label="Builds">
			{#each items as item (item.id)}
				{@const v = votes[item.id] ?? { upvoted: item.upvoted, upvotes: item.upvotes }}
				<li class="row">
					<span class="rank" aria-label={`Rank ${item.rank}`}>{item.rank}</span>
					<a class="logo" href={item.url} tabindex="-1" aria-hidden="true">
						{#if item.logo}
							<img src={item.logo} alt="" width="48" height="48" loading="lazy" />
						{:else}
							<span class="initial">{item.name.slice(0, 1).toUpperCase()}</span>
						{/if}
					</a>
					<div class="body">
						<a class="name" href={item.url}>{item.name}</a>
						<p class="tagline">{item.tagline}</p>
						{#if item.description}<p class="desc">{item.description}</p>{/if}
						<p class="meta">
							by <a href={`/@${item.author.handle}`}>{item.author.displayName}</a>
							{#if item.repoUrl}
								· <a href={item.repoUrl} rel="noopener noreferrer nofollow ugc" target="_blank">
									Repo
								</a>{/if}
							{#if item.liveUrl}
								· <a href={item.liveUrl} rel="noopener noreferrer nofollow ugc" target="_blank">
									Live
								</a>{/if}
							{#if item.aiScore !== null}
								· <span
									class="estimate"
									title="The AI’s guess from the listing. It doesn’t change the rank."
								>
									AI estimate {item.aiScore}/10
								</span>{/if}
						</p>
					</div>
					{#if data.signedIn && !item.mine}
						<button
							type="button"
							class="vote"
							class:on={v.upvoted}
							aria-pressed={v.upvoted}
							aria-label={`Upvote ${item.name}, ${v.upvotes} upvotes`}
							onclick={() => upvote(item)}
						>
							<ChevronUp size={20} strokeWidth={1.5} aria-hidden="true" />
							<span>{v.upvotes}</span>
						</button>
					{:else}
						<a
							class="vote"
							href={item.mine ? `/discover/new?build=${item.id}` : '/signin?next=/discover'}
							aria-label={item.mine
								? `Edit your listing, ${v.upvotes} upvotes`
								: `Sign in to upvote, ${v.upvotes} upvotes`}
						>
							<ChevronUp size={20} strokeWidth={1.5} aria-hidden="true" />
							<span>{v.upvotes}</span>
						</a>
					{/if}
				</li>
			{/each}
		</ol>
		<LoadMore hasMore={!!cursor} {loading} error={loadError} onmore={more} />
	{/if}
</div>

<style>
	.discover {
		display: grid;
		gap: var(--space-5);
		padding: var(--space-4) 0 var(--space-7);
		min-width: 0;
	}

	header {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
		justify-content: space-between;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.list {
		display: grid;
		margin: 0;
		border-bottom: 1px solid var(--rule);
		padding: 0;
		list-style: none;
	}

	.row {
		display: grid;
		grid-template-columns: 1.5rem 48px minmax(0, 1fr) auto;
		gap: var(--space-3);
		align-items: start;
		padding: var(--space-4) 0;
		border-top: 1px solid var(--rule);
	}

	.rank {
		padding-top: var(--space-3);
		font-size: var(--text-secondary);
		font-variant-numeric: tabular-nums;
		color: var(--muted);
		text-align: right;
	}

	.logo {
		display: block;
		width: 48px;
		height: 48px;
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--hover);
	}

	.logo img {
		display: block;
		width: 48px;
		height: 48px;
		aspect-ratio: 1;
		object-fit: cover;
	}

	.initial {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		font-family: var(--font-heading);
		font-size: var(--text-section);
	}

	.body {
		min-width: 0;
	}

	.name {
		font-weight: 600;
		color: inherit;
		text-decoration: none;
	}

	.name:hover {
		text-decoration: underline;
	}

	.name:focus-visible,
	.meta a:focus-visible,
	.vote:focus-visible {
		outline: var(--focus-ring);
	}

	.tagline,
	.desc,
	.meta {
		margin: var(--space-1) 0 0;
		overflow-wrap: anywhere;
	}

	.desc,
	.meta {
		font-size: var(--text-secondary);
		color: var(--muted);
	}

	.meta a {
		color: inherit;
	}

	.estimate {
		white-space: nowrap;
	}

	.vote {
		display: grid;
		justify-items: center;
		min-width: var(--tap);
		min-height: var(--tap);
		padding: var(--space-1) var(--space-2);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--hover);
		color: inherit;
		font: inherit;
		font-size: var(--text-secondary);
		text-decoration: none;
		cursor: pointer;
	}

	.vote:hover {
		background: var(--pressed);
	}

	.vote.on {
		color: var(--accent-text);
		background: var(--pressed);
	}
</style>
