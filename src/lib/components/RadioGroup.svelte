<!-- Radio group: default, checked, focus, disabled, error. -->
<script lang="ts">
	type Option = { value: string; label: string; disabled?: boolean };
	type Props = {
		legend: string;
		name: string;
		options: Option[];
		value?: string;
		error?: string;
		disabled?: boolean;
		inline?: boolean;
	};
	let {
		legend,
		name,
		options,
		value = $bindable(''),
		error,
		disabled = false,
		inline = false
	}: Props = $props();
</script>

<fieldset class:inline {disabled} aria-describedby={error ? `${name}-error` : undefined}>
	<legend>{legend}</legend>
	<div class="options">
		{#each options as opt (opt.value)}
			<label class="radio" class:disabled={disabled || opt.disabled}>
				<input type="radio" {name} value={opt.value} bind:group={value} disabled={opt.disabled} />
				<span class="dot" aria-hidden="true"></span>
				<span>{opt.label}</span>
			</label>
		{/each}
	</div>
	{#if error}<p class="error" id="{name}-error" role="alert">{error}</p>{/if}
</fieldset>

<style>
	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: var(--space-2);
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.options {
		display: grid;
		gap: var(--space-1);
	}

	.inline .options {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}

	.radio {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		font-size: var(--text-secondary);
		cursor: pointer;
	}

	.radio.disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}

	.dot {
		flex: none;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		border-radius: var(--radius-full);
		background: var(--fill);
	}

	.radio:hover .dot {
		background: var(--hover);
	}

	.radio:active .dot {
		background: var(--pressed);
	}

	input:checked + .dot {
		background: var(--selected);
	}

	input:checked + .dot::after {
		content: '';
		width: 10px;
		height: 10px;
		border-radius: var(--radius-full);
		background: var(--text);
	}

	input:focus-visible + .dot {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.error {
		margin: var(--space-1) 0 0;
		color: var(--danger-text);
		font-size: var(--text-caption);
	}
</style>
