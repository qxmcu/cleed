<!--
  Left nav. Desktop (≥1200): 240 px with labels and joined communities.
  Tablet (768–1199): icon-only, with a toggle that expands the labels. Hidden on phones.
-->
<script lang="ts">
	import { PanelLeftOpen, PanelLeftClose } from '@lucide/svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import { MAIN_NAV } from './nav.ts';

	type Props = { user: ShellUser | null; path: string };
	let { user, path }: Props = $props();
	let expanded = $state(false);
	const items = $derived(MAIN_NAV.filter((i) => !('member' in i && i.member) || user));
</script>

<nav class="leftnav" class:expanded aria-label="Main">
	<button
		type="button"
		class="toggle"
		aria-expanded={expanded}
		aria-label={expanded ? 'Collapse menu' : 'Expand menu'}
		onclick={() => (expanded = !expanded)}
	>
		{#if expanded}<PanelLeftClose size={20} strokeWidth={1.5} />{:else}<PanelLeftOpen
				size={20}
				strokeWidth={1.5}
			/>{/if}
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
			<p class="heading label">Your communities</p>
			<ul>
				{#each user.joined as c (c.slug)}
					<li>
						<a
							href="/c/{c.slug}"
							class="item small"
							title={c.name}
							aria-current={path === `/c/${c.slug}` ? 'page' : undefined}
						>
							<span class="dot tone-{c.color}" aria-hidden="true"></span>
							<span class="label">{c.name}</span>
						</a>
					</li>
				{/each}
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
		overflow-y: auto;
	}

	ul {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.item {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border-radius: var(--radius-button);
		color: var(--paper);
		font-size: var(--text-secondary);
		text-decoration: none;
		white-space: nowrap;
	}

	.item :global(svg) {
		flex: none;
		color: var(--muted);
	}

	.item:hover {
		background: var(--hover);
	}

	.item:active {
		background: var(--pressed);
	}

	.item.active {
		background: var(--selected);
		font-weight: 600;
	}

	.item.active :global(svg) {
		color: var(--paper);
	}

	.toggle {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		cursor: pointer;
	}

	.toggle:hover {
		background: var(--hover);
	}

	.toggle:active {
		background: var(--pressed);
	}

	.joined {
		padding-top: var(--space-3);
		border-top: 1px solid var(--rule);
	}

	.heading {
		margin: 0 0 var(--space-2);
		padding: 0 var(--space-3);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.dot {
		flex: none;
		width: 8px;
		height: 8px;
		margin: 0 6px;
		border-radius: var(--radius-full);
	}

	.tone-terracotta {
		background: var(--terracotta);
	}

	.tone-ochre {
		background: var(--ochre);
	}

	.tone-olive {
		background: var(--olive);
	}

	.tone-dusty-blue {
		background: var(--dusty-blue);
	}

	.tone-clay {
		background: var(--clay);
	}

	/* Tablet: icon-only unless expanded; desktop always shows labels. */
	@media (width < 1200px) {
		.leftnav:not(.expanded) .label,
		.leftnav:not(.expanded) .heading {
			display: none;
		}

		.leftnav:not(.expanded) .item {
			justify-content: center;
			width: var(--tap);
			padding: 0;
		}
	}

	@media (width >= 1200px) {
		.toggle {
			display: none;
		}
	}
</style>
