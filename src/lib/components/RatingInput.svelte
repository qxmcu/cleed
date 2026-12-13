<!-- 1–5 rating as a radio group of tonal boxes (one tap each). -->
<script lang="ts">
	type Props = { legend: string; name: string; value?: number | null; disabled?: boolean };
	let { legend, name, value = $bindable(null), disabled = false }: Props = $props();
</script>

<fieldset class="rating" {disabled}>
	<legend>{legend}</legend>
	<div class="opts">
		{#each [1, 2, 3, 4, 5] as n (n)}
			<label class:on={value === n}>
				<input type="radio" {name} value={n} bind:group={value} />
				<span>{n}</span>
			</label>
		{/each}
	</div>
</fieldset>

<style>
	.rating {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		float: left;
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.opts {
		display: flex;
		gap: var(--space-1);
	}

	label {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border-radius: var(--radius-button);
		background: var(--fill);
		font-weight: 500;
		cursor: pointer;
	}

	label:hover {
		background: var(--hover);
	}

	label:active {
		background: var(--pressed);
	}

	label.on {
		background: var(--selected);
		font-weight: 700;
	}

	input {
		position: absolute;
		opacity: 0;
		inset: 0;
		margin: 0;
		cursor: pointer;
	}

	label:has(input:focus-visible) {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	fieldset:disabled label {
		opacity: 0.5;
		cursor: not-allowed;
	}
</style>
