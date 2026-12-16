<!-- Top-bar search (GET /search). -->
<script lang="ts">
	import { Search } from '@lucide/svelte';
</script>

<form class="search" action="/search" method="get" role="search">
	<label for="site-search" class="visually-hidden">Search Cleed</label>
	<Search size={16} strokeWidth={1.5} aria-hidden="true" />
	<input
		id="site-search"
		name="q"
		type="search"
		placeholder="Search builds, people and communities"
		autocomplete="off"
	/>
</form>

<style>
	.search {
		position: relative;
		display: flex;
		align-items: center;
		width: 100%;
		min-width: 0;
	}

	.search > :global(svg) {
		position: absolute;
		left: var(--space-3);
		color: var(--muted);
		pointer-events: none;
	}

	input {
		width: 100%;
		min-width: 0;
		height: var(--control);
		padding: 0 var(--space-3) 0 calc(var(--space-3) + 24px);
		border: 1px solid transparent;
		border-radius: var(--radius-input);
		background: var(--surface);
		color: var(--text);
		font-size: var(--text-secondary);
	}

	input::placeholder {
		color: var(--muted);
	}

	input:hover {
		background: var(--raised);
	}

	input:focus {
		border-color: var(--rule-strong);
		outline: none;
		background: var(--well);
	}

	input:focus-visible {
		border-color: var(--accent-text);
	}

	input::-webkit-search-cancel-button {
		filter: grayscale(1);
	}
</style>
