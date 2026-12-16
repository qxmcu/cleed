<!--
  Right rail (≥ 1200 px; below the feed on tablets). Pages pass their own blocks
  (Needs feedback, trending news). Signed-out visitors get a short note first.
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
		<section class="block" aria-labelledby="what-is-cleed">
			<h2 id="what-is-cleed">What is Cleed?</h2>
			<p>A place to share what you're building and get feedback on it.</p>
			<Button href={signInHref(path)} variant="primary" full>Join Cleed</Button>
		</section>
	{/if}
	{#if children}{@render children()}{/if}
	<footer class="foot">
		<nav aria-label="About Cleed">
			<ul class="links">
				{#each RAIL_LINKS as l (l.href)}
					<li><a href={l.href}>{l.label}</a></li>
				{/each}
			</ul>
		</nav>
		<p class="legal">© {new Date().getFullYear()} Cleed · Essential cookies only</p>
	</footer>
</aside>

<style>
	.rail {
		display: grid;
		align-content: start;
		gap: var(--space-5);
		width: 100%;
		min-width: 0;
		max-width: var(--max-feed);
	}

	@media (width >= 1200px) {
		.rail {
			position: sticky;
			top: calc(var(--topbar-height) + var(--space-5));
			align-self: start;
			max-width: none;
		}
	}

	.block {
		display: grid;
		gap: var(--space-3);
	}

	h2 {
		margin: 0;
		font-size: var(--text-secondary);
		font-weight: 600;
	}

	p {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.foot {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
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
		min-height: 28px;
		color: var(--muted);
		text-decoration: none;
	}

	.links a:hover {
		color: var(--text);
		text-decoration: underline;
	}

	.legal {
		font-size: var(--text-caption);
	}
</style>
