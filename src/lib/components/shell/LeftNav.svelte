<!--
  Left nav (hidden on phones, where the bottom bar takes over).
  ≥ 1200: labels by default, collapsible to icons. 768–1199: icons by default, expandable.
  The choice is kept in a first-party cookie so the server renders the same width.
  "Your communities" is a disclosure that remembers whether it was closed.
-->
<script lang="ts">
	import { ChevronDown, PanelLeftClose, PanelLeftOpen } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import { NAV_COMMUNITIES_COOKIE, saveNavPref } from '#lib/shared/nav-prefs.ts';
	import { MAIN_NAV } from './nav.ts';

	type Props = {
		user: ShellUser | null;
		path: string;
		mode: 'auto' | 'collapsed' | 'expanded';
		communitiesClosed?: boolean;
		ontoggle: () => void;
	};
	let { user, path, mode, communitiesClosed = false, ontoggle }: Props = $props();
	const items = $derived(MAIN_NAV.filter((i) => !('member' in i && i.member) || user));

	// Whether labels show depends on the width when the mode is 'auto'.
	let wideScreen = $state(true);
	onMount(() => {
		const mq = window.matchMedia('(width >= 1200px)');
		wideScreen = mq.matches;
		const onChange = () => (wideScreen = mq.matches);
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});
	const open = $derived(mode === 'expanded' || (mode === 'auto' && wideScreen));

	let listOpen = $derived(!communitiesClosed);
	function toggleList() {
		listOpen = !listOpen;
		saveNavPref(NAV_COMMUNITIES_COOKIE, listOpen ? 'open' : 'closed');
	}
</script>

<nav class="leftnav" aria-label="Main">
	<button
		type="button"
		class="toggle item"
		aria-expanded={open}
		aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
		title={open ? 'Collapse sidebar' : 'Expand sidebar'}
		onclick={ontoggle}
	>
		<span class="icon-open" aria-hidden="true"><PanelLeftClose size={20} strokeWidth={1.5} /></span>
		<span class="icon-closed" aria-hidden="true">
			<PanelLeftOpen size={20} strokeWidth={1.5} />
		</span>
		<span class="label">Collapse</span>
	</button>
	<ul>
		{#each items as item (item.href)}
			{@const active = item.match(path)}
			<li>
				<a
					href={item.href}
					class="item"
					class:active
					aria-current={active ? 'page' : undefined}
					title={item.label}
				>
					<item.icon size={20} strokeWidth={1.5} aria-hidden="true" />
					<span class="label">{item.label}</span>
				</a>
			</li>
		{/each}
	</ul>
	{#if user?.joined.length}
		<div class="joined">
			<button
				type="button"
				class="disclosure label"
				aria-expanded={listOpen}
				aria-controls="nav-communities"
				onclick={toggleList}
			>
				<span>Your communities</span>
				<span class="chev" class:closed={!listOpen} aria-hidden="true">
					<ChevronDown size={16} strokeWidth={1.5} />
				</span>
			</button>
			<ul id="nav-communities" class:hidden-list={!listOpen}>
				{#each user.joined as c (c.slug)}
					{@const active = path === `/c/${c.slug}`}
					<li>
						<a
							href="/c/{c.slug}"
							class="item small"
							class:active
							title={c.name}
							aria-current={active ? 'page' : undefined}
						>
							<span class="tile tone-{c.color}" aria-hidden="true">
								{c.name.slice(0, 1).toUpperCase()}
							</span>
							<span class="label">{c.name}</span>
						</a>
					</li>
				{/each}
				<li>
					<a href="/c" class="item small all label">All communities</a>
				</li>
			</ul>
		</div>
	{/if}
</nav>

<style>
	.leftnav {
		position: sticky;
		top: calc(var(--topbar-height) + var(--space-4));
		align-self: start;
		display: grid;
		gap: var(--space-2);
		max-height: calc(100dvh - var(--topbar-height) - var(--space-5));
		overflow: hidden auto;
		scrollbar-width: thin;
	}

	ul {
		display: grid;
		gap: 2px;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.item {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-secondary);
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
	}

	.item.small {
		min-height: 36px;
	}

	.item :global(svg) {
		flex: none;
	}

	.item:hover {
		background: var(--hover);
		color: var(--text);
	}

	.item:active {
		background: var(--pressed);
	}

	.item.active {
		background: var(--surface);
		color: var(--text);
		font-weight: 550;
	}

	.item.active::before {
		position: absolute;
		top: 8px;
		bottom: 8px;
		left: 0;
		width: 2px;
		background: var(--accent);
		content: '';
	}

	.toggle {
		width: 100%;
	}

	.icon-closed {
		display: none;
	}

	.icon-open,
	.icon-closed {
		line-height: 0;
	}

	.joined {
		padding-top: var(--space-3);
		border-top: 1px solid var(--rule);
	}

	.disclosure {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-caption);
		cursor: pointer;
	}

	.disclosure:hover {
		background: var(--hover);
		color: var(--text);
	}

	.chev {
		line-height: 0;
		transition: transform var(--motion-fast) var(--ease);
	}

	.chev.closed {
		transform: rotate(-90deg);
	}

	.hidden-list {
		display: none;
	}

	.tile {
		display: grid;
		flex: none;
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: var(--radius-sm);
		color: var(--text);
		font-size: 11px;
		font-weight: 600;
	}

	.all {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.tone-terracotta {
		background: var(--tone-terracotta);
	}

	.tone-ochre {
		background: var(--tone-ochre);
	}

	.tone-olive {
		background: var(--tone-olive);
	}

	.tone-dusty-blue {
		background: var(--tone-blue);
	}

	.tone-clay {
		background: var(--tone-clay);
	}

	/* Icon-only: tablets by default, or anywhere once collapsed. */
	@media (width < 1200px) {
		:global([data-nav='auto']) .leftnav .label,
		:global([data-nav='collapsed']) .leftnav .label {
			display: none;
		}

		:global([data-nav='auto']) .leftnav .item,
		:global([data-nav='collapsed']) .leftnav .item {
			justify-content: center;
			width: var(--tap);
			padding: 0;
		}

		:global([data-nav='auto']) .leftnav .icon-open,
		:global([data-nav='collapsed']) .leftnav .icon-open {
			display: none;
		}

		:global([data-nav='auto']) .leftnav .icon-closed,
		:global([data-nav='collapsed']) .leftnav .icon-closed {
			display: inline;
		}

		/* The communities list stays visible as tiles when there are no labels. */
		:global([data-nav='auto']) .leftnav .hidden-list,
		:global([data-nav='collapsed']) .leftnav .hidden-list {
			display: grid;
		}
	}

	@media (width >= 1200px) {
		:global([data-nav='collapsed']) .leftnav .label {
			display: none;
		}

		:global([data-nav='collapsed']) .leftnav .item {
			justify-content: center;
			width: var(--tap);
			padding: 0;
		}

		:global([data-nav='collapsed']) .leftnav .icon-open {
			display: none;
		}

		:global([data-nav='collapsed']) .leftnav .icon-closed {
			display: inline;
		}

		:global([data-nav='collapsed']) .leftnav .hidden-list {
			display: grid;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.chev {
			transition: none;
		}
	}
</style>
