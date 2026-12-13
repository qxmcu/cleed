<!--
  Right rail (≥1200 px). Pages pass their own blocks (Ship Friday top 3, Needs feedback,
  trending news); signed-out visitors always get the "What is Cleed?" card first.
  Footer links sit at the bottom.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import Button from '../Button.svelte';
	import { RAIL_LINKS, signInHref } from './nav.ts';

	type Props = { signedIn: boolean; path: string; children?: Snippet };
	let { signedIn, path, children }: Props = $props();
</script>

<aside class="rail" aria-label="More from Cleed">
	{#if !signedIn}
		<section class="card" aria-labelledby="what-is-cleed">
			<h2 id="what-is-cleed">What is Cleed?</h2>
			<p>A portfolio and community for builders. Kind by design, every decision explained.</p>
			<Button href={signInHref(path)} full>Sign in to start</Button>
		</section>
	{/if}
	{#if children}{@render children()}{/if}
	<nav aria-label="About Cleed">
		<ul class="links">
			{#each RAIL_LINKS as l (l.href)}
				<li>
					<a href={l.href} rel={l.href.startsWith('http') ? 'noopener' : undefined}>{l.label}</a>
				</li>
			{/each}
		</ul>
	</nav>
</aside>

<style>
	.rail {
		display: grid;
		gap: var(--space-4);
		width: 100%;
		max-width: 640px;
		margin: 0 auto;
	}

	@media (width >= 1200px) {
		.rail {
			position: sticky;
			top: calc(var(--topbar-height) + var(--space-4));
			align-self: start;
			max-width: none;
		}
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-caption);
	}

	.links a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		color: var(--muted);
		text-decoration: none;
	}

	.links a:hover {
		color: var(--paper);
		text-decoration: underline;
	}
</style>
