<!-- Theme switch: Dark / Paper / System segmented control. Applies instantly; remembered per device. -->
<script lang="ts">
	import { applyTheme, type Theme } from '#lib/shared/theme.ts';

	let { theme = $bindable('dark') }: { theme?: Theme } = $props();
	const OPTIONS: { id: Theme; label: string }[] = [
		{ id: 'dark', label: 'Dark' },
		{ id: 'paper', label: 'Paper' },
		{ id: 'system', label: 'System' }
	];
</script>

<div class="switch" role="radiogroup" aria-label="Theme">
	{#each OPTIONS as o (o.id)}
		<button
			type="button"
			role="radio"
			aria-checked={theme === o.id}
			class:active={theme === o.id}
			onclick={() => {
				theme = o.id;
				applyTheme(o.id);
			}}
			onkeydown={(e) => {
				const i = OPTIONS.findIndex((x) => x.id === theme);
				const step =
					e.key === 'ArrowRight' || e.key === 'ArrowDown'
						? 1
						: e.key === 'ArrowLeft' || e.key === 'ArrowUp'
							? -1
							: 0;
				if (!step) return;
				e.preventDefault();
				const next = OPTIONS[(i + step + OPTIONS.length) % OPTIONS.length];
				if (!next) return;
				theme = next.id;
				applyTheme(next.id);
				const parent = (e.currentTarget as HTMLElement).parentElement;
				(parent?.children[OPTIONS.indexOf(next)] as HTMLElement | undefined)?.focus();
			}}
			tabindex={theme === o.id ? 0 : -1}
		>
			{o.label}
		</button>
	{/each}
</div>

<style>
	.switch {
		display: inline-flex;
		gap: var(--space-1);
		padding: var(--space-1);
		border-radius: var(--radius-button);
		background: var(--fill);
	}

	button {
		min-width: 64px;
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-input);
		background: transparent;
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 500;
		cursor: pointer;
	}

	button:hover {
		background: var(--hover);
		color: var(--paper);
	}

	button.active {
		background: var(--selected);
		color: var(--paper);
		font-weight: 600;
	}
</style>
