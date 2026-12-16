<!--
  Search (build-spec › Search): one box, tabs Top · Posts · Builds · People, suggestions after
  2 characters (people first), recent searches kept on this device only. Empty: "No results
  for 'x'. Check spelling or try a broader word."
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { Search } from '@lucide/svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { FLAIRS } from '#lib/shared/catalog.ts';
	import type { SearchResult } from '#lib/server/content/search.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const RECENT_KEY = 'cleed.recent-searches';

	let value = $state('');
	let result = $state<SearchResult | null>(null);
	let loadingMore = $state(false);
	$effect.pre(() => {
		value = data.q;
		result = data.result;
	});

	const tabs = $derived(
		(['top', 'posts', 'builds', 'people'] as const).map((id) => ({
			id,
			label: { top: 'Top', posts: 'Posts', builds: 'Builds', people: 'People' }[id],
			href: `/search?q=${encodeURIComponent(data.q)}${id === 'top' ? '' : '&type=' + id}`
		}))
	);
	const flair = (id: string) => FLAIRS.find((f) => f.id === id)?.label ?? id;
	const empty = $derived(
		!!result && !result.posts.length && !result.builds.length && !result.people.length
	);

	// Recent searches stay in this browser (spec).
	let recent = $state<string[]>([]);
	onMount(() => {
		try {
			recent = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
		} catch {
			recent = [];
		}
		if (data.q) remember(data.q);
	});
	function remember(q: string) {
		recent = [q, ...recent.filter((r) => r !== q)].slice(0, 8);
		localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
	}
	function clearRecent() {
		recent = [];
		localStorage.removeItem(RECENT_KEY);
	}

	let suggestions = $state<{
		people: { handle: string; name: string }[];
		builds: { id: string; slug: string; name: string }[];
	}>({ people: [], builds: [] });
	let timer: ReturnType<typeof setTimeout> | undefined;
	function oninput() {
		clearTimeout(timer);
		const q = value.trim();
		if (q.length < 2 || q === data.q) {
			suggestions = { people: [], builds: [] };
			return;
		}
		timer = setTimeout(async () => {
			const res = await api<typeof suggestions>('/search/suggest?q=' + encodeURIComponent(q));
			if (res.ok && value.trim() === q) suggestions = res.data;
		}, 200);
	}
	function submit(e: SubmitEvent) {
		e.preventDefault();
		const q = value.trim();
		suggestions = { people: [], builds: [] };
		if (!q) return;
		void goto(
			`/search?q=${encodeURIComponent(q)}${data.type === 'top' ? '' : '&type=' + data.type}`
		);
	}

	async function more() {
		if (!result?.cursor) return;
		loadingMore = true;
		const res = await api<SearchResult>(
			`/search?q=${encodeURIComponent(data.q)}&type=${data.type}&cursor=${result.cursor}`
		);
		loadingMore = false;
		if (!res.ok) return void toast('error', res.message);
		result = {
			...result,
			posts: [...result.posts, ...res.data.posts],
			builds: [...result.builds, ...res.data.builds],
			people: [...result.people, ...res.data.people],
			cursor: res.data.cursor
		};
	}
</script>

<svelte:head>
	<title>{data.q ? `${data.q} · Search` : 'Search'} · cleed.</title>
	<meta name="description" content="Search posts, builds and people on Cleed." />
	<meta name="robots" content="noindex" />
</svelte:head>

<section class="search-page" aria-labelledby="search-h">
	<h1 id="search-h">Search</h1>
	<form role="search" onsubmit={submit} class="box">
		<label for="q" class="visually-hidden">Search Cleed</label>
		<Search size={20} strokeWidth={1.5} aria-hidden="true" />
		<input
			id="q"
			name="q"
			type="search"
			bind:value
			{oninput}
			placeholder="Search builds, devlogs, builders…"
			autocomplete="off"
			maxlength="100"
			aria-controls="suggestions"
		/>
		<Button type="submit" variant="primary">Search</Button>
	</form>
	{#if suggestions.people.length || suggestions.builds.length}
		<ul id="suggestions" class="suggest" aria-label="Suggestions">
			{#each suggestions.people as p (p.handle)}
				<li>
					<a href="/@{p.handle}">
						<strong>{p.name}</strong> <span class="muted">@{p.handle}</span>
					</a>
				</li>
			{/each}
			{#each suggestions.builds as b (b.id)}
				<li><a href="/b/{b.id}/{b.slug}"><span class="muted">Build</span> {b.name}</a></li>
			{/each}
		</ul>
	{/if}

	{#if !data.q}
		{#if recent.length}
			<section class="recent" aria-labelledby="recent-h">
				<div class="row">
					<h2 id="recent-h">Recent searches</h2>
					<Button variant="ghost" size="sm" onclick={clearRecent}>Clear</Button>
				</div>
				<ul>
					{#each recent as r (r)}<li><a href="/search?q={encodeURIComponent(r)}">{r}</a></li>{/each}
				</ul>
				<p class="muted">Kept on this device only.</p>
			</section>
		{:else}
			<p class="muted">Search posts, builds and people by name or words in them.</p>
		{/if}
	{:else}
		<Tabs {tabs} active={data.type} label="Result types" />
		{#if data.error}
			<EmptyState
				title="Search isn’t working right now"
				text="Something broke on our side. It's been logged."
			>
				{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
			</EmptyState>
		{:else if empty}
			<EmptyState title="No results for ‘{data.q}’" text="Check spelling or try a broader word." />
		{:else if result}
			{#if result.people.length}
				<section aria-labelledby="people-h">
					{#if data.type === 'top'}<h2 id="people-h">People</h2>{:else}<h2
							id="people-h"
							class="visually-hidden"
						>
							People
						</h2>{/if}
					<ul class="hits">
						{#each result.people as p (p.id)}
							<li>
								<a href="/@{p.handle}" class="hit">
									<strong>{p.display_name}</strong>
									<span class="muted">@{p.handle}{p.is_builder ? ' · Builder' : ''}</span>
									{#if p.one_liner}<span class="snippet">{p.one_liner}</span>{/if}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if result.builds.length}
				<section aria-labelledby="builds-h">
					{#if data.type === 'top'}<h2 id="builds-h">Builds</h2>{:else}<h2
							id="builds-h"
							class="visually-hidden"
						>
							Builds
						</h2>{/if}
					<ul class="hits">
						{#each result.builds as b (b.id)}
							<li>
								<a href="/b/{b.id}/{b.slug}" class="hit">
									<strong>{b.name}</strong>
									<span class="muted">
										by @{b.author} · {b.build_status === 'launched'
											? 'Launched'
											: b.build_status === 'wip'
												? 'WIP'
												: 'Idea'}
									</span>
									{#if b.one_liner}<span class="snippet">{b.one_liner}</span>{/if}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if result.posts.length}
				<section aria-labelledby="posts-h">
					{#if data.type === 'top'}<h2 id="posts-h">Posts</h2>{:else}<h2
							id="posts-h"
							class="visually-hidden"
						>
							Posts
						</h2>{/if}
					<ul class="hits">
						{#each result.posts as p (p.id)}
							<li>
								<a href="/p/{p.id}/{p.slug}" class="hit">
									<strong>{p.title ?? p.snippet.slice(0, 80)}</strong>
									<span class="muted">
										{flair(p.flair)} · @{p.author} · <RelativeTime at={p.created_at} /> · {p.comments}
										comments
									</span>
									{#if p.title && p.snippet}<span class="snippet">{p.snippet}</span>{/if}
								</a>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if data.type === 'top'}
				<p class="muted">Showing the best matches. Pick a tab to see them all.</p>
			{:else if result.cursor}
				<Button onclick={more} loading={loadingMore} full>Load more</Button>
			{:else}
				<p class="muted end">You're all caught up.</p>
			{/if}
		{/if}
	{/if}
</section>

<style>
	.search-page {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--text-section);
	}

	h2 {
		margin: var(--space-2) 0;
		font-size: var(--text-small-heading);
	}

	.box {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.box > :global(svg) {
		position: absolute;
		left: var(--space-3);
		color: var(--muted);
		pointer-events: none;
	}

	input {
		flex: 1;
		min-width: 0;
		min-height: var(--tap);
		padding: 0 var(--space-3) 0 calc(var(--space-3) * 2 + 18px);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
		font-size: var(--text-body);
	}

	input:focus {
		border-color: var(--accent-text);
		outline: none;
	}

	.box :global(button) {
		flex: none;
	}

	.suggest,
	.hits,
	.recent ul {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.suggest li,
	.hits li,
	.recent li {
		border-bottom: 1px solid var(--rule);
	}

	.suggest a,
	.recent a {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-2);
		color: var(--text);
		text-decoration: none;
	}

	.hit {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-2);
		color: var(--text);
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	.hit:hover,
	.suggest a:hover,
	.recent a:hover {
		background: var(--hover);
	}

	.hit:active,
	.suggest a:active,
	.recent a:active {
		background: var(--pressed);
	}

	.snippet {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.end {
		text-align: center;
	}
</style>
