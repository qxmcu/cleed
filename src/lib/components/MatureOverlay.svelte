<!--
  Mature overlay. mode comes from matureMode(viewer): "hidden" renders a short notice only
  (the server normally leaves these posts out entirely); "blurred" shows the content behind
  "Mature: tap to show" until revealed.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { EyeOff } from '@lucide/svelte';
	import type { MatureMode } from '#lib/shared/mature.ts';

	type Props = { mode: MatureMode; children: Snippet };
	let { mode, children }: Props = $props();
	let revealed = $state(false);
</script>

{#if mode === 'hidden'}
	<p class="hidden-note">
		<EyeOff size={16} strokeWidth={1.5} aria-hidden="true" /> This post is marked Mature and isn't shown.
	</p>
{:else if revealed}
	{@render children()}
{:else}
	<div class="wrap">
		<div class="content" aria-hidden="true" inert>{@render children()}</div>
		<button type="button" class="reveal" onclick={() => (revealed = true)}>
			<EyeOff size={20} strokeWidth={1.5} aria-hidden="true" />
			<span>Mature: tap to show</span>
		</button>
	</div>
{/if}

<style>
	.wrap {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-card);
	}

	.content {
		filter: blur(18px);
		user-select: none;
	}

	.reveal {
		position: absolute;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: var(--space-2);
		border: 0;
		background: var(--scrim);
		color: var(--paper);
		font-weight: 600;
		cursor: pointer;
	}

	.hidden-note {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
