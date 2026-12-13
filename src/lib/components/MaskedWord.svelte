<!-- Masked word: shows "f***"; tap to reveal only when canReveal (adults with masking off). -->
<script lang="ts">
	type Props = { masked: string; word?: string; canReveal?: boolean };
	let { masked, word, canReveal = false }: Props = $props();
	let shown = $state(false);
</script>

{#if canReveal && word}
	<button
		type="button"
		class="masked"
		class:shown
		aria-label={shown ? word : `${masked} (masked, tap to reveal)`}
		onclick={() => (shown = !shown)}
	>
		{shown ? word : masked}
	</button>
{:else}
	<span class="masked static">{masked}<span class="visually-hidden"> (masked)</span></span>
{/if}

<style>
	.masked {
		display: inline;
		padding: 0 2px;
		border: 0;
		border-radius: var(--radius-input);
		background: var(--fill);
		color: inherit;
		font: inherit;
	}

	button.masked {
		cursor: pointer;
	}

	button.masked:hover {
		background: var(--hover);
	}

	button.masked:active {
		background: var(--pressed);
	}
</style>
