<!-- The AI report in its fixed template: summary, four lists, then the counts. -->
<script lang="ts">
	import { REPORT_SECTIONS, type ReportBody, type Tally } from '#lib/shared/forms.ts';
	import RelativeTime from '../RelativeTime.svelte';
	import Tallies from './Tallies.svelte';

	let {
		body,
		tallies,
		responseCount,
		createdAt,
		screenCounts = true
	}: {
		body: ReportBody;
		tallies: Tally[];
		responseCount: number;
		createdAt: number;
		/** Off where the page already shows live counts: the report's own then appear in print only. */
		screenCounts?: boolean;
	} = $props();
</script>

<div class="report">
	<p class="meta">
		From {responseCount}
		{responseCount === 1 ? 'answer' : 'answers'} · written <RelativeTime at={createdAt} /> · AI summary,
		check it against the answers
	</p>
	<section aria-labelledby="r-summary">
		<h2 id="r-summary">Summary</h2>
		<p>{body.summary}</p>
	</section>
	{#each REPORT_SECTIONS as s (s.key)}
		<section aria-labelledby="r-{s.key}">
			<h2 id="r-{s.key}">{s.title}</h2>
			{#if body[s.key].length}
				<ul>
					{#each body[s.key] as item (item)}<li>{item}</li>{/each}
				</ul>
			{:else}
				<p class="muted">Nothing came up.</p>
			{/if}
		</section>
	{/each}
	<section aria-labelledby="r-counts" class:print-only={!screenCounts}>
		<h2 id="r-counts">Answers by question</h2>
		<Tallies {tallies} total={responseCount} />
	</section>
</div>

<style>
	.print-only {
		display: none;
	}

	@media print {
		.print-only {
			display: block;
		}
	}

	.report {
		display: grid;
		gap: var(--space-5);
	}

	section {
		display: grid;
		gap: var(--space-2);
		break-inside: avoid;
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
	}

	ul {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding-left: var(--space-5);
	}

	.meta,
	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
