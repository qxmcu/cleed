<!-- Top-bar search (GET /search). "/" focuses it from anywhere except text fields. -->
<script lang="ts">
	import { Search } from '@lucide/svelte';

	let input = $state<HTMLInputElement>();

	function onkeydown(e: KeyboardEvent) {
		if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
		const t = e.target as HTMLElement | null;
		if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
		e.preventDefault();
		input?.focus();
	}
</script>

<svelte:window {onkeydown} />

<form class="search" action="/search" method="get" role="search">
	<label for="site-search" class="visually-hidden">Search Cleed</label>
	<Search size={16} strokeWidth={1.5} aria-hidden="true" />
	<input
		bind:this={input}
		id="site-search"
		name="q"
		type="search"
		placeholder="Search builds, devlogs, builders…"
		autocomplete="off"
		aria-keyshortcuts="/"
	/>
	<kbd aria-hidden="true">/</kbd>
</form>

<style>
	.search {
		position: relative;
		display: flex;
		align-items: center;
		width: 100%;
		max-width: 560px;
	}

	.search > :global(svg) {
		position: absolute;
		left: var(--space-3);
		color: var(--muted);
		pointer-events: none;
	}

	input {
		width: 100%;
		min-height: var(--tap);
		padding: 0 var(--space-7) 0 calc(var(--space-3) + 24px);
		border: 0;
		border-radius: var(--radius-input);
		background: var(--fill-input);
		color: var(--paper);
	}

	input::placeholder {
		color: var(--muted);
	}

	input:hover {
		background: var(--hover);
	}

	input:focus {
		background: var(--raised);
	}

	kbd {
		position: absolute;
		right: var(--space-3);
		padding: 0 var(--space-2);
		border-radius: var(--radius-input);
		background: var(--fill);
		color: var(--muted);
		font-family: var(--font-code);
		font-size: var(--text-caption);
	}

	input:focus + kbd {
		display: none;
	}
</style>
