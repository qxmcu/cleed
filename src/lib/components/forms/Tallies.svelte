<!-- Counts for choice and rating questions, and how many answered the text ones. -->
<script lang="ts">
	import type { Tally } from '#lib/shared/forms.ts';

	let { tallies, total }: { tallies: Tally[]; total: number } = $props();
</script>

<ol class="tallies">
	{#each tallies as t, i (t.id)}
		<li>
			<h3>{i + 1}. {t.label}</h3>
			{#if t.counts}
				<ul class="bars">
					{#each t.counts as c (c.option)}
						<li>
							<span class="label">{c.option}</span>
							<meter
								min="0"
								max={Math.max(total, 1)}
								value={c.count}
								aria-label="{c.option}: {c.count}"
							></meter>
							<span class="n">{c.count}</span>
						</li>
					{/each}
				</ul>
			{:else if t.ratings}
				<p class="avg">
					{#if t.average !== null && t.average !== undefined}
						<strong>{t.average}</strong> average from {t.answered}
						{t.answered === 1 ? 'rating' : 'ratings'}
					{:else}
						No ratings yet
					{/if}
				</p>
				<ul class="bars">
					{#each t.ratings as count, n (n)}
						<li>
							<span class="label">{n + 1}</span>
							<meter
								min="0"
								max={Math.max(t.answered, 1)}
								value={count}
								aria-label="{n + 1}: {count}"
							></meter>
							<span class="n">{count}</span>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">{t.answered} written {t.answered === 1 ? 'answer' : 'answers'}</p>
			{/if}
		</li>
	{/each}
</ol>

<style>
	.tallies {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.tallies > li {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
		break-inside: avoid;
	}

	h3 {
		margin: 0;
		font-size: var(--text-body);
		font-weight: 600;
	}

	.bars {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.bars li {
		display: grid;
		grid-template-columns: minmax(0, 10rem) minmax(0, 1fr) 3ch;
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-secondary);
	}

	.label {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.n {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	meter {
		width: 100%;
		height: 6px;
		border: 0;
		border-radius: 0;
		background: var(--raised);
		appearance: none;
	}

	meter::-webkit-meter-bar {
		height: 6px;
		border: 0;
		border-radius: 0;
		background: var(--raised);
	}

	meter::-webkit-meter-optimum-value,
	meter::-webkit-meter-suboptimum-value,
	meter::-webkit-meter-even-less-good-value {
		background: var(--text);
	}

	meter::-moz-meter-bar {
		background: var(--text);
	}

	.avg,
	.muted {
		margin: 0;
		font-size: var(--text-secondary);
	}

	.muted {
		color: var(--muted);
	}
</style>
