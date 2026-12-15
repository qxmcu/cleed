<!--
  A GIF in a comment or chat. When the viewer chose "Show GIFs only after a tap" (on by default
  for under-18s), the GIF isn't loaded until they press Show GIF; its description shows instead.
-->
<script lang="ts">
	import { page } from '$app/state';
	import { Play } from '@lucide/svelte';

	let {
		src,
		alt,
		width,
		height,
		class: cls = '',
		onerror
	}: {
		src: string;
		alt: string;
		width: number;
		height: number;
		class?: string;
		onerror?: () => void;
	} = $props();

	let shown = $state(false);
	const onTap = $derived(page.data.gifsOnTap === true);
</script>

{#if onTap && !shown}
	<button type="button" class="tap {cls}" onclick={() => (shown = true)}>
		<Play size={20} strokeWidth={1.5} aria-hidden="true" />
		<span class="label">Show GIF</span>
		{#if alt}<span class="alt">{alt}</span>{/if}
	</button>
{:else}
	<img class={cls} {src} {alt} {width} {height} loading="lazy" {onerror} />
{/if}

<style>
	.tap {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-1);
		width: 240px;
		max-width: 100%;
		min-height: 120px;
		padding: var(--space-3);
		border: 0;
		border-radius: var(--radius-card);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		cursor: pointer;
	}

	.tap:hover {
		background: var(--hover);
	}

	.tap:active {
		background: var(--pressed);
	}

	.tap:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.label {
		font-weight: 600;
	}

	.alt {
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
