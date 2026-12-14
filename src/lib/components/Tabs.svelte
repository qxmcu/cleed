<!--
  Tabs: page tabs (links, aria-current) or a segmented control (buttons, aria-pressed).
  States: active, inactive, focus, with count badge. Scrolls horizontally on phones.
-->
<script lang="ts">
	type Tab = { id: string; label: string; href?: string; count?: number };
	type Props = {
		tabs: Tab[];
		active: string;
		variant?: 'page' | 'segmented';
		label: string;
		onselect?: (id: string) => void;
	};
	let { tabs, active = $bindable(), variant = 'page', label, onselect }: Props = $props();

	function select(id: string) {
		active = id;
		onselect?.(id);
	}
</script>

<nav class="tabs {variant}" aria-label={label}>
	{#each tabs as t (t.id)}
		{#if t.href}
			<a
				href={t.href}
				class="tab"
				class:active={t.id === active}
				aria-current={t.id === active ? 'page' : undefined}
			>
				{t.label}{#if t.count !== undefined}<span class="count">
						{t.count > 99 ? '99+' : t.count}
					</span>{/if}
			</a>
		{:else}
			<button
				type="button"
				class="tab"
				class:active={t.id === active}
				aria-pressed={t.id === active}
				onclick={() => select(t.id)}
			>
				{t.label}{#if t.count !== undefined}<span class="count">
						{t.count > 99 ? '99+' : t.count}
					</span>{/if}
			</button>
		{/if}
	{/each}
</nav>

<style>
	.tabs {
		display: flex;
		min-width: 0;
		max-width: 100%;
		gap: var(--space-1);
		overflow-x: auto;
		scrollbar-width: none;
	}

	.tab {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font-size: var(--text-secondary);
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		transition: background-color var(--motion-fast) var(--ease);
	}

	.tab:hover {
		background: var(--hover);
		color: var(--paper);
	}

	.tab:active {
		background: var(--pressed);
	}

	.tab.active {
		background: var(--selected);
		color: var(--paper);
		font-weight: 600;
	}

	.segmented {
		display: inline-flex;
		max-width: 100%;
		overflow-x: auto;
		scrollbar-width: none;
		padding: var(--space-1);
		border-radius: var(--radius-button);
		background: var(--fill);
	}

	.segmented .tab {
		min-height: 36px;
	}

	.count {
		display: inline-grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		padding: 0 var(--space-1);
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-caption);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
</style>
