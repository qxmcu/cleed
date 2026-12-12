<!--
  Flair chip: 8 flairs sharing 5 accents. Display mode (a label) or toggle mode
  (a button with aria-pressed). States: default, selected (check + semibold), disabled.
-->
<script lang="ts">
	import { Check } from '@lucide/svelte';
	import { FLAIRS, type Flair } from '#lib/shared/catalog.ts';

	type Props = {
		flair: Flair;
		selectable?: boolean;
		selected?: boolean;
		disabled?: boolean;
		onclick?: () => void;
	};
	let { flair, selectable = false, selected = false, disabled = false, onclick }: Props = $props();
	const label = $derived(FLAIRS.find((f) => f.id === flair)?.label ?? flair);
</script>

{#if selectable}
	<button
		type="button"
		class="chip flair-{flair}"
		class:selected
		aria-pressed={selected}
		{disabled}
		{onclick}
	>
		<span class="dot" aria-hidden="true"></span>
		{#if selected}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}
		{label}
	</button>
{:else}
	<span class="chip static flair-{flair}"><span class="dot" aria-hidden="true"></span>{label}</span>
{/if}

<style>
	.chip {
		--flair: var(--muted);

		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-caption);
		font-weight: 500;
		white-space: nowrap;
		cursor: pointer;
		transition: background-color var(--motion-fast) var(--ease);
	}

	.chip.static {
		min-height: 26px;
		cursor: default;
	}

	button.chip {
		position: relative;
	}

	button.chip::before {
		/* invisible 44 px tap area */
		content: '';
		position: absolute;
		inset: -4px 0;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--flair);
	}

	button.chip:hover:not(:disabled) {
		background: var(--hover);
	}

	button.chip:active:not(:disabled) {
		background: var(--pressed);
	}

	.chip.selected {
		background: var(--selected);
		font-weight: 600;
	}

	.chip:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.flair-show_and_tell {
		--flair: var(--flair-show-and-tell);
	}

	.flair-devlog {
		--flair: var(--flair-devlog);
	}

	.flair-engineering {
		--flair: var(--flair-engineering);
	}

	.flair-design {
		--flair: var(--flair-design);
	}

	.flair-ai_workflow {
		--flair: var(--flair-ai-workflow);
	}

	.flair-discussion {
		--flair: var(--flair-discussion);
	}

	.flair-ask {
		--flair: var(--flair-ask);
	}

	.flair-news {
		--flair: var(--flair-news);
	}
</style>
