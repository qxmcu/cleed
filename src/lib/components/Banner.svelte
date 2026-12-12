<!--
  Global banner (top of the centre column, one at a time). The 5 kinds, in priority order:
  restricted, teen_pending, busy, terms, notifications. Dismissible per kind (spec).
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Lock, Hourglass, Gauge, FileText, Bell, X } from '@lucide/svelte';

	export type BannerKind = 'restricted' | 'teen_pending' | 'busy' | 'terms' | 'notifications';
	const DISMISSIBLE: Record<BannerKind, boolean> = {
		restricted: false,
		teen_pending: false,
		busy: false,
		terms: true,
		notifications: true
	};
	const ICONS = {
		restricted: Lock,
		teen_pending: Hourglass,
		busy: Gauge,
		terms: FileText,
		notifications: Bell
	};
	const TONE: Record<BannerKind, string> = {
		restricted: 'clay',
		teen_pending: 'ochre',
		busy: 'ochre',
		terms: 'blue',
		notifications: 'blue'
	};

	type Props = { kind: BannerKind; children: Snippet; actions?: Snippet; ondismiss?: () => void };
	let { kind, children, actions, ondismiss }: Props = $props();
	const Icon = $derived(ICONS[kind]);
</script>

<div class="banner tone-{TONE[kind]}" role="region" aria-label="Notice">
	<Icon size={20} strokeWidth={1.5} aria-hidden="true" />
	<div class="text">{@render children()}</div>
	{#if actions}<div class="actions">{@render actions()}</div>{/if}
	{#if DISMISSIBLE[kind]}
		<button type="button" class="x" aria-label="Dismiss" onclick={ondismiss}>
			<X size={16} strokeWidth={1.5} />
		</button>
	{/if}
</div>

<style>
	.banner {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-3) var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-size: var(--text-secondary);
	}

	.tone-clay > :global(svg) {
		color: var(--clay-text);
	}

	.tone-ochre > :global(svg) {
		color: var(--ochre-text);
	}

	.tone-blue > :global(svg) {
		color: var(--dusty-blue-text);
	}

	.text {
		flex: 1 1 200px;
	}

	.text :global(p) {
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.x {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.x:hover {
		background: var(--hover);
		color: var(--paper);
	}
</style>
