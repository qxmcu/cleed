<!-- Footer (phones and signed-out pages): trust and legal links plus a theme toggle. -->
<script lang="ts">
	import type { Theme } from '#lib/shared/theme.ts';
	import Logo from '../Logo.svelte';
	import ThemeSwitch from '../ThemeSwitch.svelte';
	import { FOOTER_LINKS } from './nav.ts';

	let { theme = $bindable() }: { theme: Theme } = $props();
</script>

<footer class="footer">
	<div class="brand">
		<Logo variant="wordmark" height={22} />
		<span>Build in the open, together</span>
	</div>
	<nav aria-label="Footer">
		<ul>
			{#each FOOTER_LINKS as l (l.href)}
				<li>
					<a href={l.href} rel={l.href.startsWith('http') ? 'noopener' : undefined}>{l.label}</a>
				</li>
			{/each}
		</ul>
	</nav>
	<div class="theme"><ThemeSwitch bind:theme /></div>
</footer>

<style>
	.footer {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-6) var(--space-4) var(--space-6);
		border-top: 1px solid var(--rule);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.brand {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		color: var(--paper);
	}

	.brand span {
		color: var(--muted);
	}

	.theme {
		justify-self: start;
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-2);
		color: var(--muted);
		text-decoration: none;
	}

	a:hover {
		color: var(--paper);
		text-decoration: underline;
	}

	@media (width >= 768px) {
		.footer {
			grid-template-columns: auto 1fr auto;
			align-items: center;
			padding: var(--space-5) var(--space-6);
		}
	}
</style>
