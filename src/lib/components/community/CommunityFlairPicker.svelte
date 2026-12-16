<!--
  Picks one community flair (post or user): toggle chips in a labelled group, one selected at a
  time. Used by the composer, the join dialog and the member's own flair setting.
-->
<script lang="ts">
	import { Check } from '@lucide/svelte';
	import type { CommunityFlair } from '#lib/shared/communities.ts';

	type Props = {
		label: string;
		flairs: CommunityFlair[];
		value?: string | null;
		error?: string;
		/** Lets the member pick none (optional user flairs). */
		allowNone?: boolean;
	};
	const uid = $props.id();
	let { label, flairs, value = $bindable(null), error, allowNone = false }: Props = $props();
</script>

<div
	class="picker"
	role="group"
	aria-labelledby="cfp-{uid}"
	aria-describedby={error ? `cfp-${uid}-err` : undefined}
>
	<span class="label" id="cfp-{uid}">{label}</span>
	<div class="chips">
		{#if allowNone}
			<button
				type="button"
				class="chip"
				class:selected={!value}
				aria-pressed={!value}
				onclick={() => (value = null)}
			>
				{#if !value}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}None
			</button>
		{/if}
		{#each flairs as f (f.id)}
			<button
				type="button"
				class="chip c-{f.color}"
				class:selected={value === f.id}
				aria-pressed={value === f.id}
				onclick={() => (value = f.id)}
			>
				<span class="dot" aria-hidden="true"></span>
				{#if value === f.id}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}
				{f.name}
			</button>
		{/each}
	</div>
	{#if error}<p class="error" id="cfp-{uid}-err" role="alert">{error}</p>{/if}
</div>

<style>
	.picker {
		display: grid;
		gap: var(--space-2);
	}

	.label {
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.chip {
		--dot: var(--muted);

		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--text);
		font: inherit;
		font-size: var(--text-caption);
		font-weight: 500;
		cursor: pointer;
	}

	.chip:hover {
		background: var(--hover);
	}

	.chip:active {
		background: var(--pressed);
	}

	.chip:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.chip.selected {
		background: var(--selected);
		font-weight: 600;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--dot);
	}

	.c-terracotta {
		--dot: var(--accent);
	}

	.c-ochre {
		--dot: var(--tone-ochre);
	}

	.c-olive {
		--dot: var(--tone-olive);
	}

	.c-dusty-blue {
		--dot: var(--tone-blue);
	}

	.c-clay {
		--dot: var(--tone-clay);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-caption);
	}
</style>
