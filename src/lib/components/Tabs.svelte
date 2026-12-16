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
		gap: var(--space-5);
		max-width: 100%;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.tabs::-webkit-scrollbar {
		display: none;
	}

	.page {
		border-bottom: 1px solid var(--rule);
	}

	.tab {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-secondary);
		font-weight: 450;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
	}

	.tab:hover {
		color: var(--text);
		text-decoration: none;
	}

	.tab.active {
		color: var(--text);
		font-weight: 550;
	}

	.page .tab.active::after {
		position: absolute;
		right: 0;
		bottom: -1px;
		left: 0;
		height: 2px;
		background: var(--accent);
		content: '';
	}

	/* Segmented: a row of small text options, the chosen one on a raised fill. */
	.segmented {
		gap: 2px;
	}

	.segmented .tab {
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border-radius: var(--radius);
	}

	.segmented .tab:hover {
		background: var(--hover);
	}

	.segmented .tab.active {
		background: var(--raised);
	}

	.count {
		display: inline-grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 5px;
		border-radius: var(--radius-sm);
		background: var(--fill);
		color: var(--muted);
		font-size: 11px;
		font-weight: 500;
	}
</style>
