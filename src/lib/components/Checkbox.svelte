<!-- Checkbox: default, checked, focus, disabled, error. Never pre-ticked by this component. -->
<script lang="ts">
	import { Check } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	type Props = {
		checked?: boolean;
		name?: string;
		value?: string;
		disabled?: boolean;
		required?: boolean;
		error?: string;
		children: Snippet;
		id?: string;
	};
	const uid = $props.id();
	let {
		checked = $bindable(false),
		name,
		value,
		disabled = false,
		required = false,
		error,
		children,
		id = `cb-${uid}`
	}: Props = $props();
</script>

<div class="wrap">
	<label class="check" class:disabled for={id}>
		<input
			type="checkbox"
			{id}
			{name}
			{value}
			{disabled}
			{required}
			bind:checked
			aria-invalid={!!error || undefined}
			aria-describedby={error ? `${id}-error` : undefined}
		/>
		<span class="box" aria-hidden="true">
			{#if checked}<Check size={14} strokeWidth={2} />{/if}
		</span>
		<span class="text">{@render children()}</span>
	</label>
	{#if error}<p class="error" id="{id}-error" role="alert">{error}</p>{/if}
</div>

<style>
	.check {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-height: var(--tap);
		padding: var(--space-2) 0;
		cursor: pointer;
	}

	.check.disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}

	.box {
		flex: none;
		display: grid;
		place-items: center;
		width: 18px;
		height: 18px;
		margin-top: 2px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		background: var(--well);
		color: var(--on-primary);
		transition: background-color var(--motion-fast) var(--ease);
	}

	.check:hover .box {
		border-color: var(--muted);
	}

	input:checked + .box {
		border-color: var(--primary);
		background: var(--primary);
	}

	input:focus-visible + .box {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	input[aria-invalid='true'] + .box {
		border-color: var(--danger-text);
	}

	.text {
		font-size: var(--text-secondary);
	}

	.error {
		margin: 0 0 0 calc(18px + var(--space-3));
		color: var(--danger-text);
		font-size: var(--text-caption);
	}
</style>
