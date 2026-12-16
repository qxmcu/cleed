<!--
  Text input / textarea: single line, multi-line with counter, search.
  States: empty, filled, focus, error with message, disabled, read-only. Always labelled.
-->
<script lang="ts">
	import { Search } from '@lucide/svelte';

	type Props = {
		label: string;
		value?: string;
		kind?: 'text' | 'multiline' | 'search' | 'email' | 'url';
		name?: string;
		placeholder?: string;
		maxlength?: number;
		rows?: number;
		error?: string;
		hint?: string;
		disabled?: boolean;
		readonly?: boolean;
		required?: boolean;
		hideLabel?: boolean;
		id?: string;
	};
	const uid = $props.id();
	let {
		label,
		value = $bindable(''),
		kind = 'text',
		name,
		placeholder,
		maxlength,
		rows = 4,
		error,
		hint,
		disabled = false,
		readonly = false,
		required = false,
		hideLabel = false,
		id = `tf-${uid}`
	}: Props = $props();

	const describedBy = $derived(
		[error ? `${id}-error` : '', hint ? `${id}-hint` : '', maxlength ? `${id}-count` : '']
			.filter(Boolean)
			.join(' ') || undefined
	);
	const over = $derived(maxlength !== undefined && value.length > maxlength);
</script>

<div class="field" class:has-error={!!error}>
	<label for={id} class:visually-hidden={hideLabel}>
		{label}{#if required}<span aria-hidden="true"> *</span>{/if}
	</label>
	<div class="control" class:search={kind === 'search'}>
		{#if kind === 'search'}<Search size={16} strokeWidth={1.5} aria-hidden="true" />{/if}
		{#if kind === 'multiline'}
			<textarea
				{id}
				{name}
				{placeholder}
				{rows}
				{disabled}
				{readonly}
				{required}
				bind:value
				aria-invalid={!!error || over || undefined}
				aria-describedby={describedBy}></textarea>
		{:else}
			<input
				{id}
				{name}
				{placeholder}
				{disabled}
				{readonly}
				{required}
				type={kind}
				bind:value
				aria-invalid={!!error || undefined}
				aria-describedby={describedBy}
			/>
		{/if}
	</div>
	<div class="below">
		{#if error}
			<p class="error" id="{id}-error" role="alert">{error}</p>
		{:else if hint}
			<p class="hint" id="{id}-hint">{hint}</p>
		{/if}
		{#if maxlength !== undefined}
			<p class="count" class:over id="{id}-count" aria-live="polite">
				{value.length}/{maxlength}
			</p>
		{/if}
	</div>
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

	.control.search :global(svg) {
		position: absolute;
		left: var(--space-3);
		color: var(--muted);
		pointer-events: none;
	}

	input,
	textarea {
		width: 100%;
		min-height: var(--tap);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		transition: border-color var(--motion-fast) var(--ease);
	}

	.search input {
		padding-left: calc(var(--space-3) + 24px);
	}

	textarea {
		resize: vertical;
		line-height: var(--leading-body);
	}

	input::placeholder,
	textarea::placeholder {
		color: var(--muted);
	}

	input:hover:not(:disabled, :read-only),
	textarea:hover:not(:disabled, :read-only) {
		border-color: var(--rule-strong);
	}

	input:focus,
	textarea:focus {
		border-color: var(--accent-text);
		outline: none;
	}

	.has-error input,
	.has-error textarea {
		border-color: var(--danger-text);
	}

	input:disabled,
	textarea:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	input:read-only,
	textarea:read-only {
		padding-left: 0;
		border-color: transparent;
		background: transparent;
	}

	.below {
		display: flex;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.below:empty {
		display: none;
	}

	.below p {
		margin: 0;
		font-size: var(--text-caption);
	}

	.hint {
		color: var(--muted);
	}

	.error {
		color: var(--danger-text);
	}

	.count {
		margin-left: auto !important;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.count.over {
		color: var(--danger-text);
		font-weight: 600;
	}
</style>
