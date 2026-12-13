<!--
  Communities directory (build-spec › Communities directory): search box, sort (Most active,
  Newest, A–Z), category chips and community cards with Join. "Create a community" shows for
  eligible members; others see why they can't yet.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { Search, Check } from '@lucide/svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Button from '#lib/components/Button.svelte';
	import CommunityCard from '#lib/components/CommunityCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { COMMUNITY_CATEGORIES } from '#lib/shared/communities.ts';
	import type { CommunityCardData } from '#lib/shared/view-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let items = $state<CommunityCardData[]>([]);
	let cursor = $state<string | null>(null);
	let value = $state('');
	let busy = $state<string | null>(null);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	$effect.pre(() => {
		items = data.result?.items ?? [];
		cursor = data.result?.nextCursor ?? null;
		value = data.q;
	});

	const href = (over: Record<string, string>) => {
		const p = { q: data.q, sort: data.sort, category: data.category, ...over };
		const parts = Object.entries(p)
			.filter(([k, v]) => v && !(k === 'sort' && v === 'active'))
			.map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
		return parts.length ? `/c?${parts.join('&')}` : '/c';
	};
	const sorts = $derived([
		{ id: 'active', label: 'Most active', href: href({ sort: 'active' }) },
		{ id: 'newest', label: 'Newest', href: href({ sort: 'newest' }) },
		{ id: 'az', label: 'A–Z', href: href({ sort: 'az' }) }
	]);

	function submit(e: SubmitEvent) {
		e.preventDefault();
		void goto(href({ q: value.trim() }));
	}

	async function toggle(c: CommunityCardData) {
		busy = c.slug;
		const res = await api(`/communities/${c.slug}/${c.joined ? 'leave' : 'join'}`, {
			method: 'POST'
		});
		busy = null;
		if (!res.ok) return void toast('error', res.message);
		items = items.map((x) =>
			x.slug === c.slug
				? { ...x, joined: !c.joined, memberCount: x.memberCount + (c.joined ? -1 : 1) }
				: x
		);
	}

	async function more() {
		if (!cursor) return;
		loading = true;
		const params = [`sort=${data.sort}`, `cursor=${encodeURIComponent(cursor)}`];
		if (data.q) params.push(`q=${encodeURIComponent(data.q)}`);
		if (data.category) params.push(`category=${data.category}`);
		const res = await api<{ items: CommunityCardData[]; nextCursor: string | null }>(
			`/communities?${params.join('&')}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		moreError = null;
		items = [...items, ...res.data.items];
		cursor = res.data.nextCursor;
	}
</script>

<svelte:head>
	<title>Communities · cleed.</title>
	<meta name="description" content="Communities on Cleed: spaces with their own rules and mods." />
	<link rel="canonical" href="/c" />
</svelte:head>

<section class="dir" aria-labelledby="dir-h">
	<div class="head">
		<h1 id="dir-h">Communities</h1>
		{#if data.result?.create.ok}
			<Button variant="primary" href="/c/new">Create a community</Button>
		{:else if data.signedIn && data.result?.create.reason}
			<p class="why muted">{data.result.create.reason}</p>
		{/if}
	</div>
	<form role="search" class="box" onsubmit={submit}>
		<label for="cq" class="visually-hidden">Search communities</label>
		<Search size={20} strokeWidth={1.5} aria-hidden="true" />
		<input id="cq" type="search" bind:value placeholder="Search communities" maxlength="40" />
	</form>
	<Tabs variant="segmented" tabs={sorts} active={data.sort} label="Sort communities" />
	<div class="chips" role="group" aria-label="Categories">
		<a class="chip" class:selected={!data.category} href={href({ category: '' })}>
			{#if !data.category}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}All
		</a>
		{#each COMMUNITY_CATEGORIES as c (c.id)}
			<a
				class="chip"
				class:selected={data.category === c.id}
				aria-current={data.category === c.id ? 'true' : undefined}
				href={href({ category: c.id })}
			>
				{#if data.category === c.id}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}
				{c.label}
			</a>
		{/each}
	</div>

	{#if data.failed}
		<EmptyState
			illustration="server-error"
			title="Communities aren’t loading"
			text="Something broke on our side. It's been logged."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else if !items.length}
		<EmptyState
			illustration="no-results"
			title={data.q ? `No communities match ‘${data.q}’` : 'No communities here yet'}
			text="Try another word or category."
		/>
	{:else}
		<ul class="grid">
			{#each items as c (c.slug)}
				<li>
					<CommunityCard
						community={c}
						signedIn={data.signedIn}
						busy={busy === c.slug}
						ontoggle={() => toggle(c)}
					/>
				</li>
			{/each}
		</ul>
		<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
	{/if}
</section>

<style>
	.dir {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
	}

	.muted {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.box {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
		color: var(--muted);
	}

	.box input {
		flex: 1;
		min-width: 0;
		min-height: var(--tap);
		border: 0;
		background: transparent;
		color: var(--paper);
		font: inherit;
	}

	.box:focus-within {
		background: var(--hover);
	}

	.chips {
		display: flex;
		gap: var(--space-2);
		overflow-x: auto;
		padding-bottom: var(--space-1);
		scrollbar-width: none;
	}

	.chip {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--space-1);
		min-height: 36px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-caption);
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
	}

	.chip::before {
		content: '';
		position: absolute;
		inset: -4px 0;
	}

	.chip:hover {
		background: var(--hover);
	}

	.chip:active {
		background: var(--pressed);
	}

	.chip.selected {
		background: var(--selected);
		font-weight: 600;
	}

	.grid {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	@media (width >= 768px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
