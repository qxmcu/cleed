<!-- Countdown chip for self-promo cooldown and cool-off timers. States: counting, done. -->
<script lang="ts">
	import { Clock, Check } from '@lucide/svelte';
	import { countdown } from '#lib/shared/format.ts';

	type Props = { until: number; label: string; doneLabel?: string; ondone?: () => void };
	let { until, label, doneLabel = 'Ready', ondone }: Props = $props();
	let now = $state(Date.now());
	const left = $derived(Math.max(0, Math.ceil((until - now) / 1000)));

	$effect(() => {
		if (left <= 0) {
			ondone?.();
			return;
		}
		const t = setInterval(() => (now = Date.now()), 1000);
		return () => clearInterval(t);
	});
</script>

<span class="chip" class:done={left <= 0} role="timer" aria-live="off">
	{#if left > 0}
		<Clock size={16} strokeWidth={1.5} aria-hidden="true" />
		<span>{label}</span>
		<span class="time" aria-label="{Math.ceil(left / 60)} minutes left">{countdown(left)}</span>
	{:else}
		<Check size={16} strokeWidth={1.5} aria-hidden="true" />
		<span>{doneLabel}</span>
	{/if}
</span>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 30px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--ochre-text);
		font-size: var(--text-caption);
		font-weight: 500;
	}

	.chip.done {
		color: var(--olive-text);
	}

	.time {
		font-family: var(--font-code);
		font-variant-numeric: tabular-nums;
	}
</style>
