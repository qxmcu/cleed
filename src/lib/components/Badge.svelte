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
	/* Small plain labels: a hairline box, tone carried by text colour only. */
	.badge {
		display: inline-flex;
		align-items: center;
		height: 18px;
		padding: 0 5px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: 11px;
		font-weight: 500;
		line-height: 1;
		white-space: nowrap;
		cursor: help;
	}

	.tone-terracotta {
		border-color: transparent;
		background: var(--tone-terracotta);
		color: var(--text);
	}

	.tone-olive,
	.tone-ochre,
	.tone-dusty-blue,
	.tone-clay {
		color: var(--text);
	}
</style>
