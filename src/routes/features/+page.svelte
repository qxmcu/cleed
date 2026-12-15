<!--
  Everything Cleed does, one line each, in five groups (src/lib/components/landing/content.ts).
  The landing page keeps to a few sections and links here. Each group heading has a small
  cut-paper scene that assembles as it scrolls into view (static without JavaScript or with
  reduced motion).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import FeatureScene, { type SceneName } from '#lib/components/landing/FeatureScene.svelte';
	import { FEATURE_GROUPS } from '#lib/components/landing/content.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const title = 'Everything in Cleed';
	const description =
		'Builds, feedback, portfolios, communities, messages, news and the safety tools behind them.';

	const SCENES: Record<string, SceneName> = {
		build: 'discover',
		people: 'devlogs',
		talk: 'messages',
		loop: 'notifications',
		safety: 'communities'
	};

	let root: HTMLElement;
	let js = $state(false);
	let seen = $state<Record<string, boolean>>({});

	/** Reduced motion: every scene is drawn from the start. */
	let still = $state(false);

	onMount(() => {
		js = true;
		still =
			matchMedia('(prefers-reduced-motion: reduce)').matches ||
			document.documentElement.dataset.reduceMotion === 'true';
		const io = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue;
					const el = e.target as HTMLElement;
					el.classList.add('in');
					seen[el.dataset.group ?? ''] = true;
					io.unobserve(el);
				}
			},
			{ rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
		);
		root.querySelectorAll('[data-group]').forEach((el) => io.observe(el));
		return () => io.disconnect();
	});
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

<article class="features" class:js aria-labelledby="features-title" bind:this={root}>
	<header>
		<h1 id="features-title">{title}</h1>
		<p class="lead">{description}</p>
	</header>

	{#each FEATURE_GROUPS as g, i (g.id)}
		<section class="group" class:flip={i % 2 === 1} aria-labelledby="g-{g.id}" data-group={g.id}>
			<div class="head">
				<h2 id="g-{g.id}">{g.title}</h2>
				<div class="scene">
					<FeatureScene name={SCENES[g.id]!} on={!js || still || !!seen[g.id]} />
				</div>
			</div>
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
		<p>Free, open source, and yours to try.</p>
		<Button variant="primary" href="/signin">Join free</Button>
	</footer>
</article>

<style>
	.features {
		display: grid;
		gap: var(--space-7);
		padding: var(--space-4) 0 var(--space-7);
		max-width: 960px;
		margin: 0 auto;
	}

	h1,
	h2 {
		font-family: var(--font-heading);
		line-height: var(--leading-heading);
		margin: 0;
	}

	h1 {
		font-size: var(--text-page-title);
	}

	h2 {
		font-size: var(--text-section);
	}

	p,
	dl,
	dd {
		margin: 0;
	}

	.lead {
		margin-top: var(--space-2);
		color: var(--muted);
		max-width: 52ch;
	}

	.group {
		display: grid;
		gap: var(--space-4);
	}

	.js .group {
		transition:
			opacity 0.7s var(--ease),
			transform 0.8s var(--ease);
	}

	.js .group:not(.in) {
		opacity: 0;
		transform: translateY(32px);
	}

	.head {
		display: grid;
		gap: var(--space-3);
		align-content: start;
	}

	.scene {
		max-width: 220px;
	}

	dl {
		display: grid;
		gap: var(--space-1);
	}

	.row {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	dt {
		font-weight: 600;
	}

	dd {
		color: var(--muted);
	}

	.end {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
	}

	@media (width >= 768px) {
		.group {
			grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
			gap: var(--space-6);
		}

		.group.flip {
			grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		}

		.group.flip .head {
			order: 2;
		}

		.head {
			position: sticky;
			top: calc(var(--topbar-height) + var(--space-5));
		}

		.row {
			grid-template-columns: minmax(0, 12rem) minmax(0, 1fr);
			gap: var(--space-4);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.js .group,
		.js .group:not(.in) {
			opacity: 1;
			transform: none;
			transition: none;
		}
	}
</style>
