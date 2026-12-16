<!-- Help and legal: every policy page with its one-line summary. -->
<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Policies · cleed.</title></svelte:head>

<section class="index" aria-labelledby="h">
	<h1 id="h">Policies</h1>
	<p class="muted">
		Plain-English rules for Cleed. All pages are first drafts until a lawyer has reviewed them.
	</p>
	<ul>
		{#each data.pages as p (p.slug)}
			<li>
				<a href="/legal/{p.slug}">{p.title}</a>
				<p>{p.summary}</p>
			</li>
		{/each}
		<li>
			<a href="/promises">Promises</a>
			<p>Four things Cleed will always do.</p>
		</li>
	</ul>
</section>

<style>
	.index {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		max-width: var(--max-text);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.muted,
	li p {
		margin: 0;
		color: var(--muted);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	li {
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
		display: grid;
		gap: var(--space-1);
	}

	li a {
		font-weight: 600;
		min-height: 44px;
		display: inline-flex;
		align-items: center;
	}
</style>
