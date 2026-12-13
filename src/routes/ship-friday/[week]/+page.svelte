<!-- Ship Friday results for one week: ranked by build score, top 5 featured. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ResultsList from '#lib/components/ship/ResultsList.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const r = $derived(data.results);
</script>

<svelte:head><title>Ship Friday {r.label} · cleed.</title></svelte:head>

<div class="sf">
	<p class="back"><a href="/ship-friday">Ship Friday</a></p>
	<h1>{r.label}</h1>
	{#if !r.entries.length}
		<EmptyState
			illustration="ship-friday"
			title="No launches this week"
			text="Nobody entered Ship Friday in this week."
		>
			{#snippet action()}<Button href="/ship-friday">This week’s board</Button>{/snippet}
		</EmptyState>
	{:else if !r.scored}
		<p class="muted" role="status">Results come out Monday 10:00 IST (UTC+5:30).</p>
		<ResultsList entries={r.entries} label="Entries" top={0} />
	{:else}
		<p class="muted">
			Ranked by build score: feedback ratings plus votes, with votes from accounts under 7 days old
			removed.
		</p>
		<ResultsList entries={r.entries} label="Results" />
	{/if}
</div>

<style>
	.sf {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		min-width: 0;
	}

	.back {
		margin: 0;
	}

	.back a {
		display: inline-flex;
		min-height: 44px;
		align-items: center;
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
</style>
