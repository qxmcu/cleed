<!-- Toggle (switch): default, checked, focus, disabled, error. -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		checked?: boolean;
		name?: string;
		disabled?: boolean;
		error?: string;
		description?: string;
		children: Snippet;
		id?: string;
		onchange?: (checked: boolean) => void;
	};
	const uid = $props.id();
	let {
		checked = $bindable(false),
		name,
		disabled = false,
		error,
		description,
		children,
		id = `tg-${uid}`,
		onchange
	}: Props = $props();
</script>

<div class="row" class:disabled>
	<label for={id} class="text">
		<span class="label" id="{id}-label">{@render children()}</span>
		{#if description}<span class="desc" id="{id}-desc">{description}</span>{/if}
	</label>
	<button
		{id}
		{name}
		type="button"
		role="switch"
		class="switch"
		aria-checked={checked}
		aria-labelledby="{id}-label"
		aria-describedby={description ? `${id}-desc` : undefined}
		aria-invalid={!!error || undefined}
		{disabled}
		onclick={() => {
			checked = !checked;
			onchange?.(checked);
		}}
	>
		<span class="knob"></span>
	</button>
</div>
{#if error}<p class="error" role="alert">{error}</p>{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		min-height: var(--tap);
	}

	.row.disabled {
		opacity: 0.5;
	}

	.text {
		display: grid;
	}

	.label {
		font-size: var(--text-secondary);
	}

	.desc {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.switch {
		position: relative;
		flex: none;
		width: 44px;
		height: 26px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-full);
		background: var(--fill);
		cursor: pointer;
		transition: background-color var(--motion-fast) var(--ease);
	}

	.switch::before {
		/* invisible tap area to reach 44 px */
		content: '';
		position: absolute;
		inset: -9px 0;
	}

	.switch:hover:not(:disabled) {
		background: var(--hover);
	}

	.switch:active:not(:disabled) {
		background: var(--pressed);
	}

	.switch[aria-checked='true'] {
		background: var(--tone-olive);
	}

	.switch:disabled {
		cursor: not-allowed;
	}

	.knob {
		position: absolute;
		top: 3px;
		left: 3px;
		width: 20px;
		height: 20px;
		border-radius: var(--radius-full);
		background: var(--muted);
		transition: transform var(--motion-fast) var(--ease);
	}

	.switch[aria-checked='true'] .knob {
		background: var(--on-accent);
		transform: translateX(18px);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-caption);
	}
</style>
