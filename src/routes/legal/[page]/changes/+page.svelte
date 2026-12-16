<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>What changed · {data.title} · cleed.</title></svelte:head>

<section class="changes" aria-labelledby="h">
	<p class="back"><a href={data.href}>{data.title}</a></p>
	<h1 id="h">What changed</h1>
	<ol>
		{#each data.changelog as c (c.version)}
			<li>
				<h2>Version {c.version} · {c.date}</h2>
				<p>{c.text}</p>
			</li>
		{/each}
	</ol>
	<p class="muted">
		Each version is kept in the repository, so the full text of earlier versions and line-by-line
		differences are on <a href="https://github.com/qxmcu/cleed/commits/main/legal/{data.slug}.md">
			GitHub
		</a>.
	</p>
</section>

<style>
	.changes {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		max-width: var(--max-text);
	}

	.back,
	p {
		margin: 0;
	}

	.back a {
		display: inline-flex;
		min-height: 44px;
		align-items: center;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	ol {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	li {
		padding: var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
		display: grid;
		gap: var(--space-2);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	.muted {
		color: var(--muted);
	}
</style>
