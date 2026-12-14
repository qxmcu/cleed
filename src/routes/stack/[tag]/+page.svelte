<!--
  /stack/:tag: builds using a tool (build-spec › Routes), newest first. States: loading more,
  empty, error. Public; signed-out visitors see the same list.
-->
<script lang="ts">
	import BuildCard from '#lib/components/BuildCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import { api } from '#lib/client/api.ts';
	import type { BuildCardData } from '#lib/shared/view-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let items = $state<BuildCardData[]>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	$effect.pre(() => {
		items = [...data.items];
		cursor = data.nextCursor;
	});

	async function more() {
		if (!cursor) return;
		loading = true;
		const res = await api<{ items: BuildCardData[]; nextCursor: string | null }>(
			`/stack/${encodeURIComponent(data.tag)}?cursor=${encodeURIComponent(cursor)}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		moreError = null;
		const seen = new Set(items.map((b) => b.id));
		items = [...items, ...res.data.items.filter((b) => !seen.has(b.id))];
		cursor = res.data.nextCursor;
	}
</script>

<svelte:head>
	<title>Builds using {data.tag} · cleed.</title>
	<meta name="description" content="Builds on Cleed made with {data.tag}." />
</svelte:head>

<section class="stack" aria-labelledby="stack-h">
	<h1 id="stack-h">Builds using <span class="tag">{data.tag}</span></h1>
	{#if data.failed}
		<EmptyState
			illustration="server-error"
			title="Builds aren’t loading"
			text="Something broke on our side. It's been logged."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else if !items.length}
		<EmptyState
			illustration="empty-builds"
			title="No builds with this tag yet"
			text="Builds list their stack when they’re posted. Add {data.tag} to yours."
		/>
	{:else}
		<ul class="list">
			{#each items as b (b.id)}
				<li><BuildCard build={b} variant="compact" /></li>
			{/each}
		</ul>
		<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
	{/if}
</section>

<style>
	.stack {
		display: grid;
		gap: var(--space-3);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.tag {
		font-family: var(--font-mono);
	}

	.list {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
