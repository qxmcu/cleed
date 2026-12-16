<!--
  Everything Cleed does, one line each, in five groups (src/lib/components/landing/content.ts).
  The landing page keeps to a few rows and links here.
-->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { FEATURE_GROUPS } from '#lib/components/landing/content.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const title = 'Features';
	const description =
		'Builds, feedback, portfolios, communities, messages, news and the safety tools behind them.';
</script>

<svelte:head>
	<title>Features · cleed.</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={data.canonical} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={data.canonical} />
	<meta property="og:image" content={data.image} />
</svelte:head>

<article class="features" aria-labelledby="features-title">
	<header>
		<h1 id="features-title">{title}</h1>
		<p class="lead">{description}</p>
	</header>

	{#each FEATURE_GROUPS as g (g.id)}
		<section class="group" aria-labelledby="g-{g.id}">
			<h2 id="g-{g.id}">{g.title}</h2>
			<dl>
				{#each g.features as f (f.title)}
					<div class="row">
						<dt>{f.title}</dt>
						<dd>{f.text}</dd>
					</div>
				{/each}
			</dl>
		</section>
	{/each}

	<footer class="end">
		<Button variant="primary" href="/signin">Join Cleed</Button>
	</footer>
</article>

<style>
	.features {
		display: grid;
		gap: var(--space-7);
		min-width: 0;
		padding: var(--space-6) 0 var(--space-5);
	}

	header {
		display: grid;
		gap: var(--space-3);
		max-width: var(--max-text);
	}

	h1,
	h2 {
		margin: 0;
	}

	h1 {
		font-size: var(--text-page-title);
	}

	.lead {
		margin: 0;
		color: var(--muted);
		font-size: 16px;
	}

	.group {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
	}

	h2 {
		font-size: var(--text-small-heading);
	}

	dl {
		display: grid;
		max-width: var(--max-text);
		margin: 0;
	}

	.row {
		display: grid;
		gap: 2px;
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	.row:first-child {
		padding-top: 0;
	}

	.row:last-child {
		padding-bottom: 0;
		border-bottom: 0;
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin: 0;
		color: var(--muted);
	}

	@media (width >= 768px) {
		.features {
			padding-top: var(--space-7);
		}

		.group {
			grid-template-columns: 200px minmax(0, 1fr);
			gap: var(--space-6);
		}
	}

	@media (width >= 1200px) {
		.group {
			grid-template-columns: 280px minmax(0, 1fr);
		}
	}
</style>
