<!-- Ship Friday entries or results: ranked build cards (top 5 large, the rest compact). -->
<script lang="ts">
	import BuildCard from '#lib/components/BuildCard.svelte';
	import type { BuildCardData } from '#lib/shared/view-types.ts';

	type Entry = { rank: number | null; finalScore: number | null; build: BuildCardData };
	let { entries, top = 5, label }: { entries: Entry[]; top?: number; label: string } = $props();
</script>

<ol class="list" aria-label={label}>
	{#each entries as e, i (e.build.id)}
		<li class:wide={e.rank !== null && i < top}>
			<BuildCard
				build={e.build}
				variant={e.rank !== null && i < top ? 'large' : 'compact'}
				rank={e.rank ?? undefined}
			/>
		</li>
	{/each}
</ol>

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
		grid-template-columns: minmax(0, 1fr);
	}

	@media (width >= 768px) {
		.list {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		li:not(.wide) {
			grid-column: 1 / -1;
		}
	}
</style>
