<!-- Native select, tonal fill: default, focus, disabled, error. -->
<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';

	type Props = {
		label: string;
		options: { value: string; label: string }[];
		value?: string;
		name?: string;
		disabled?: boolean;
		error?: string;
		hideLabel?: boolean;
		id?: string;
	};
	const uid = $props.id();
	let {
		label,
		options,
		value = $bindable(''),
		name,
		disabled = false,
		error,
		hideLabel = false,
		id = `sel-${uid}`
	}: Props = $props();
</script>

<div class="field">
	<label for={id} class:visually-hidden={hideLabel}>{label}</label>
	<div class="control">
		<select
			{id}
			{name}
			{disabled}
			bind:value
			aria-invalid={!!error || undefined}
			aria-describedby={error ? `${id}-error` : undefined}
		>
			{#each options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
		</select>
		<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
	</div>
	{#if error}<p class="error" id="{id}-error" role="alert">{error}</p>{/if}
</div>

<style>
	.field {
		display: grid;
		gap: var(--space-2);
	}

	label {
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.control {
		position: relative;
		display: flex;
		align-items: center;
	}

	.control :global(svg) {
		position: absolute;
		right: var(--space-3);
		pointer-events: none;
		color: var(--muted);
	}

	select {
		width: 100%;
		min-height: var(--tap);
		padding: 0 calc(var(--space-3) + 24px) 0 var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		appearance: none;
		cursor: pointer;
	}

	select:hover:not(:disabled) {
		border-color: var(--rule-strong);
	}

	select:focus {
		border-color: var(--accent-text);
		outline: none;
	}

	select:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	select[aria-invalid='true'] {
		border-color: var(--danger-text);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-caption);
	}
</style>
