<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const title = 'About Cleed';
	const description =
		'Cleed is an open-source home for student and indie builders to share projects, get feedback and build a portfolio.';
</script>

<svelte:head>
	<title>{title} · cleed.</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={data.canonical} />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={data.canonical} />
	<meta property="og:image" content={data.image} />
</svelte:head>

<article class="about" aria-labelledby="about-title">
	<h1 id="about-title">{title}</h1>
	<p>{description}</p>

	<section aria-labelledby="build-title">
		<h2 id="build-title">Share what you’re building</h2>
		<p>
			Post a build, share progress in devlogs and tell other builders what works and what could
			improve. Pin your best work to your profile so people can see what you’ve made.
		</p>
	</section>

	<section aria-labelledby="trust-title">
		<h2 id="trust-title">How Cleed is run</h2>
		<p>
			AI labels show why a post was flagged, and people make the final moderation decisions. Cleed’s
			code is open source. Built by one student with AI pair-programming, every change reviewed.
		</p>
		<ul>
			<li><a href="/legal/moderation">Moderation and AI transparency</a></li>
			<li><a href="/promises">Promises</a></li>
			<li><a href="/status">Status</a></li>
			<li><a href="/changelog">Changelog</a></li>
			<li><a href="https://github.com/qxmcu/cleed">GitHub</a></li>
		</ul>
	</section>
</article>

<style>
	.about {
		display: grid;
		gap: var(--space-5);
		max-width: var(--max-text);
		padding: var(--space-4) 0 var(--space-7);
	}

	section {
		display: grid;
		gap: var(--space-2);
	}

	h1,
	h2 {
		font-family: var(--font-heading);
	}

	h1 {
		font-size: var(--text-page-title);
	}

	h2 {
		font-size: var(--text-card-title);
	}

	h1,
	h2,
	p,
	ul {
		margin: 0;
	}

	ul {
		list-style: none;
		padding: 0;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
	}
</style>
