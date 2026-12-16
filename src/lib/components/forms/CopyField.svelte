<!-- A read-only value with a Copy button (share links and README snippets). -->
<script lang="ts">
	import { Copy } from '@lucide/svelte';
	import Button from '../Button.svelte';
	import { toast } from '../toast.svelte.ts';

	let {
		label,
		value,
		multiline = false
	}: { label: string; value: string; multiline?: boolean } = $props();
	const uid = $props.id();

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
			toast('success', `${label} copied`);
		} catch {
			toast('error', 'Couldn’t copy. Select the text and copy it yourself.');
		}
	}
</script>

<div class="copy">
	<label for="cf-{uid}">{label}</label>
	<div class="row">
		{#if multiline}
			<textarea id="cf-{uid}" readonly rows="3" onfocus={(e) => e.currentTarget.select()}
				>{value}</textarea
			>
		{:else}
			<input id="cf-{uid}" readonly {value} onfocus={(e) => e.currentTarget.select()} />
		{/if}
		<Button onclick={copy}>
			{#snippet icon()}<Copy size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
			Copy
		</Button>
	</div>
</div>

<style>
	.copy {
		display: grid;
		gap: var(--space-1);
	}

	label {
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: start;
		gap: var(--space-2);
	}

	input,
	textarea {
		width: 100%;
		min-height: var(--control);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font-family: var(--font-code);
		font-size: var(--text-caption);
		resize: none;
	}

	input:focus-visible,
	textarea:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 1px;
	}
</style>
