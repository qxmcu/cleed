<script lang="ts">
	import Markdown from '#lib/components/Markdown.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Changelog · cleed.</title>
	<meta name="description" content="What changed on Cleed, newest first." />
</svelte:head>

<article class="page" aria-labelledby="changelog-h">
	<h1 id="changelog-h">Changelog</h1>
	<p class="muted">
		What changed on Cleed, newest first. Every change is in the
		<a href="https://github.com/qxmcu/cleed/commits/main">public repository</a>.
	</p>
	<Markdown html={data.html} />
</article>

<style>
	.page {
		display: grid;
		gap: var(--space-3);
		max-width: var(--max-text);
		margin: 0 auto;
		padding: var(--space-4) var(--space-3);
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
