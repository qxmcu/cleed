<!-- Badge: Builder, Mod, Admin, OP, New here, Mature, AI-assisted, Collaborator. Plain, with a tooltip. -->
<script lang="ts">
	import { BADGES, type BadgeKind } from '#lib/shared/catalog.ts';
	import Tooltip from './Tooltip.svelte';

	let { kind }: { kind: BadgeKind } = $props();
	const b = $derived(BADGES[kind]);
</script>

<Tooltip text={b.tip}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<span class="badge tone-{b.tone}" tabindex="0">{b.label}</span>
</Tooltip>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		height: 22px;
		padding: 0 var(--space-2);
		border-radius: var(--radius-full);
		font-size: var(--text-caption);
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
		cursor: help;
	}

	.tone-neutral {
		background: var(--fill);
		color: var(--paper);
	}

	.tone-olive {
		background: var(--olive);
		color: var(--on-accent);
	}

	.tone-ochre {
		background: var(--ochre);
		color: var(--on-accent);
	}

	.tone-terracotta {
		background: var(--fill);
		color: var(--terracotta-text);
	}

	.tone-dusty-blue {
		background: var(--dusty-blue);
		color: var(--on-accent);
	}

	.tone-clay {
		background: var(--clay);
		color: var(--on-accent);
	}
</style>
