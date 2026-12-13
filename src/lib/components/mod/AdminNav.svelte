<!-- The admin console's page list (build-spec › Admin console, 8 pages). -->
<script lang="ts">
	let { current }: { current: string } = $props();
	const PAGES = [
		['', 'Dashboard'],
		['queue', 'Queue'],
		['users', 'Users'],
		['communities', 'Communities'],
		['news-sources', 'News sources'],
		['grievances', 'Grievances and legal'],
		['controls', 'Controls'],
		['gifs', 'GIFs']
	] as const;
</script>

<nav class="admin-nav" aria-label="Admin">
	{#each PAGES as [path, title] (path)}
		<a
			href={'/admin' + (path ? '/' + path : '')}
			aria-current={current === path ? 'page' : undefined}
		>
			{title}
		</a>
	{/each}
</nav>

<style>
	.admin-nav {
		display: flex;
		gap: var(--space-1);
		overflow-x: auto;
	}

	a {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border-radius: var(--radius-button);
		color: var(--muted);
		text-decoration: none;
		white-space: nowrap;
	}

	a:hover {
		background: var(--hover);
		color: var(--paper);
	}

	a[aria-current='page'] {
		background: var(--selected);
		color: var(--paper);
		font-weight: 600;
	}
</style>
