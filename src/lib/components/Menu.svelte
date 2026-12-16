<!--
  Menu / dropdown: a button that opens a list of actions. Keyboard: Enter/Space/ArrowDown open
  and focus the first item; arrows move; Home/End; Escape closes and returns focus; Tab closes.
-->
<script lang="ts">
	import type { Component } from 'svelte';

	export type MenuItem = {
		id: string;
		label: string;
		href?: string;
		danger?: boolean;
		disabled?: boolean;
		icon?: Component<{ size?: number; strokeWidth?: number }>;
		separatorBefore?: boolean;
	};
	type Props = {
		label: string;
		items: MenuItem[];
		align?: 'start' | 'end';
		open?: boolean;
		onselect?: (id: string) => void;
		trigger: import('svelte').Snippet;
		triggerClass?: string;
	};
	const uid = $props.id();
	let {
		label,
		items,
		align = 'end',
		open = $bindable(false),
		onselect,
		trigger,
		triggerClass = ''
	}: Props = $props();

	const id = `menu-${uid}`;
	let btn = $state<HTMLButtonElement>();
	let list = $state<HTMLElement>();

	function itemsEls(): HTMLElement[] {
		return list
			? Array.from(
					list.querySelectorAll<HTMLElement>('[role="menuitem"]:not([aria-disabled="true"])')
				)
			: [];
	}
	function focusAt(i: number) {
		const els = itemsEls();
		if (!els.length) return;
		els[(i + els.length) % els.length]?.focus();
	}
	async function openMenu(focusIndex = 0) {
		open = true;
		await Promise.resolve();
		requestAnimationFrame(() => focusAt(focusIndex));
	}
	function closeMenu(returnFocus = true) {
		open = false;
		if (returnFocus) btn?.focus();
	}
	function onTriggerKey(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			void openMenu(0);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			void openMenu(-1);
		}
	}
	function onListKey(e: KeyboardEvent) {
		const els = itemsEls();
		const i = els.indexOf(document.activeElement as HTMLElement);
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			focusAt(i + 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			focusAt(i - 1);
		} else if (e.key === 'Home') {
			e.preventDefault();
			focusAt(0);
		} else if (e.key === 'End') {
			e.preventDefault();
			focusAt(-1);
		} else if (e.key === 'Escape') {
			e.preventDefault();
			closeMenu();
		} else if (e.key === 'Tab') {
			closeMenu(false);
		}
	}
	function choose(item: MenuItem) {
		if (item.disabled) return;
		onselect?.(item.id);
		closeMenu();
	}
</script>

<svelte:window
	onclick={(e) => {
		if (open && btn && list && !btn.contains(e.target as Node) && !list.contains(e.target as Node))
			closeMenu(false);
	}}
/>

<div class="menu-wrap">
	<button
		bind:this={btn}
		type="button"
		class="trigger {triggerClass}"
		aria-label={label}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={id}
		onclick={() => (open ? closeMenu() : openMenu(0))}
		onkeydown={onTriggerKey}
	>
		{@render trigger()}
	</button>
	{#if open}
		<div
			bind:this={list}
			{id}
			role="menu"
			aria-label={label}
			class="menu {align}"
			tabindex="-1"
			onkeydown={onListKey}
		>
			{#each items as item (item.id)}
				{#if item.separatorBefore}<div class="sep" role="separator"></div>{/if}
				{#if item.href && !item.disabled}
					<a
						role="menuitem"
						tabindex="-1"
						href={item.href}
						class="item"
						class:danger={item.danger}
						onclick={() => choose(item)}
					>
						{#if item.icon}<item.icon size={16} strokeWidth={1.5} />{/if}{item.label}
					</a>
				{:else}
					<button
						type="button"
						role="menuitem"
						tabindex="-1"
						class="item"
						class:danger={item.danger}
						aria-disabled={item.disabled || undefined}
						onclick={() => choose(item)}
					>
						{#if item.icon}<item.icon size={16} strokeWidth={1.5} />{/if}{item.label}
					</button>
				{/if}
			{/each}
		</div>
	{/if}
</div>

<style>
	.menu-wrap {
		position: relative;
		display: inline-flex;
	}

	.trigger {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.trigger:hover,
	.trigger[aria-expanded='true'] {
		background: var(--hover);
		color: var(--text);
	}

	.menu {
		position: absolute;
		top: calc(100% + var(--space-1));
		z-index: var(--z-menu);
		display: grid;
		min-width: 200px;
		padding: var(--space-1);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.menu.end {
		right: 0;
	}

	.menu.start {
		left: 0;
	}

	.item {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-input);
		background: transparent;
		color: var(--text);
		font-size: var(--text-secondary);
		text-align: left;
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
	}

	.item:hover,
	.item:focus-visible {
		background: var(--hover);
	}

	.item:active {
		background: var(--pressed);
	}

	.item.danger {
		color: var(--danger-text);
	}

	.item[aria-disabled='true'] {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.sep {
		height: 1px;
		margin: var(--space-1) var(--space-2);
		background: var(--rule);
	}
</style>
