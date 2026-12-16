<!-- Site footer (phones and signed-out pages): site and legal links. -->
<script lang="ts">
	import Logo from '../Logo.svelte';
	import { FOOTER_COLUMNS } from './nav.ts';
</script>

<footer class="footer">
	<div class="inner">
		<div class="brand">
			<Logo variant="wordmark" height={18} />
		</div>
		<nav class="cols" aria-label="Footer">
			{#each FOOTER_COLUMNS as col (col.title)}
				<div class="col">
					<h2>{col.title}</h2>
					<ul>
						{#each col.links as l (l.href)}
							<li><a href={l.href}>{l.label}</a></li>
						{/each}
					</ul>
				</div>
			{/each}
		</nav>
		<div class="bottom">
			<span>© {new Date().getFullYear()} Cleed</span>
			<span class="end">
				<a href="https://buymeatea.in/qxmcu" target="_blank" rel="noopener noreferrer">
					Buy me a tea
				</a>
				<span>Essential cookies only</span>
			</span>
		</div>
	</div>
</footer>

<style>
	.footer {
		border-top: 1px solid var(--rule);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.inner {
		display: grid;
		gap: var(--space-5);
		max-width: calc(1080px + 2 * var(--space-6));
		margin: 0 auto;
		padding: var(--space-6) var(--space-4);
	}

	.brand {
		color: var(--text);
		line-height: 0;
	}

	.cols {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-5);
	}

	h2 {
		margin: 0 0 var(--space-2);
		color: var(--text);
		font-family: var(--font-body);
		font-size: var(--text-caption);
		font-weight: 600;
		letter-spacing: 0;
	}

	ul {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		color: var(--muted);
		text-decoration: none;
	}

	a:hover {
		color: var(--text);
		text-decoration: underline;
	}

	.bottom {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2) var(--space-4);
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
		font-size: var(--text-caption);
	}

	@media (width >= 768px) {
		.inner {
			grid-template-columns: minmax(0, 1fr) auto;
			padding: var(--space-7) var(--space-6) var(--space-5);
		}

		.cols {
			grid-template-columns: repeat(2, minmax(160px, auto));
			gap: var(--space-7);
		}

		.bottom {
			grid-column: 1 / -1;
		}
	}

	.end {
		display: inline-flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.end a {
		color: inherit;
	}
</style>
