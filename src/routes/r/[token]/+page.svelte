<!-- A shared feedback report: the AI summary and counts, never the answers themselves. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Report from '#lib/components/forms/Report.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const r = $derived(data.report);
</script>

<svelte:head>
	<title>{r.title} · Feedback report · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<article class="shared" aria-labelledby="report-h">
	<header>
		<p class="eyebrow">Feedback report for <a href={r.build.url}>{r.build.name}</a></p>
		<h1 id="report-h">{r.title}</h1>
		<div class="no-print">
			<Button size="sm" onclick={() => window.print()}>Save as PDF</Button>
		</div>
	</header>
	<Report
		body={r.body}
		tallies={r.tallies}
		responseCount={r.responseCount}
		createdAt={r.createdAt}
	/>
</article>

<style>
	.shared {
		display: grid;
		gap: var(--space-5);
		width: 100%;
		max-width: var(--max-text);
		margin-inline: auto;
	}

	header {
		display: grid;
		justify-items: start;
		gap: var(--space-2);
	}

	.eyebrow {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	@media print {
		.no-print {
			display: none;
		}
	}
</style>
