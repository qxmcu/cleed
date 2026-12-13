<!--
  Phone bottom bar: Home, News, New (centre, terracotta), Communities, Notifications.
  Hides while scrolling down, reappears on scroll up. Hidden from 768 px.
-->
<script lang="ts">
	import { House, Newspaper, Plus, Users, Bell } from '@lucide/svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import { badgeCount } from '#lib/shared/format.ts';
	import { signInHref } from './nav.ts';

	type Props = { user: ShellUser | null; path: string; hidden?: boolean };
	let { user, path, hidden = false }: Props = $props();

	let tucked = $state(false);
	let lastY = 0;
	function onscroll() {
		const y = window.scrollY;
		if (Math.abs(y - lastY) < 8) return;
		tucked = y > lastY && y > 64;
		lastY = y;
	}

	const isHome = $derived(
		['/', '/latest', '/top', '/following', '/discussions', '/ship-friday'].includes(path)
	);
	const newHref = $derived(user ? '/new' : signInHref('/new'));
	const bellHref = $derived(user ? '/notifications' : signInHref('/notifications'));
</script>

<svelte:window {onscroll} />

{#if !hidden}
	<nav class="bottombar" class:tucked aria-label="Main">
		<a href="/" class="tab" aria-current={isHome ? 'page' : undefined}>
			<House size={20} strokeWidth={1.5} aria-hidden="true" /><span>Home</span>
		</a>
		<a href="/news" class="tab" aria-current={path.startsWith('/news') ? 'page' : undefined}>
			<Newspaper size={20} strokeWidth={1.5} aria-hidden="true" /><span>News</span>
		</a>
		<a href={newHref} class="tab new" aria-label="New post">
			<span class="plus"><Plus size={24} strokeWidth={1.5} aria-hidden="true" /></span>
		</a>
		<a
			href="/c"
			class="tab"
			aria-current={path === '/c' || path.startsWith('/c/') ? 'page' : undefined}
		>
			<Users size={20} strokeWidth={1.5} aria-hidden="true" /><span>Communities</span>
		</a>
		<a
			href={bellHref}
			class="tab"
			aria-current={path.startsWith('/notifications') ? 'page' : undefined}
		>
			<span class="bell">
				<Bell size={20} strokeWidth={1.5} aria-hidden="true" />
				{#if user?.unread}<span class="count" aria-hidden="true">
						{badgeCount(user.unread)}
					</span>{/if}
			</span>
			<span>
				Notifications{#if user?.unread}<span class="visually-hidden"> unread</span>{/if}
			</span>
		</a>
	</nav>
{/if}

<style>
	.bottombar {
		position: fixed;
		right: 0;
		bottom: 0;
		left: 0;
		z-index: var(--z-sticky);
		display: grid;
		grid-template-columns: repeat(5, 1fr);
		height: calc(var(--bottombar-height) + env(safe-area-inset-bottom));
		padding-bottom: env(safe-area-inset-bottom);
		border-top: 1px solid var(--rule);
		background: var(--ink);
		transition: transform var(--motion-fast) var(--ease);
	}

	.bottombar.tucked {
		transform: translateY(100%);
	}

	.bottombar:focus-within {
		transform: none;
	}

	.tab {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 2px;
		min-width: 0;
		color: var(--muted);
		font-size: 11px;
		text-decoration: none;
	}

	.tab span:last-child {
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tab:active {
		background: var(--pressed);
	}

	.tab:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}

	.tab[aria-current='page'] {
		color: var(--paper);
		font-weight: 600;
	}

	.plus {
		display: grid;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: var(--radius-full);
		background: var(--terracotta);
		color: var(--on-terracotta);
	}

	.new:hover .plus,
	.new:active .plus {
		background: var(--terracotta-pressed);
	}

	.bell {
		position: relative;
	}

	.count {
		position: absolute;
		top: -6px;
		left: 12px;
		min-width: 16px;
		height: 16px;
		padding: 0 3px;
		border-radius: var(--radius-full);
		background: var(--terracotta);
		color: var(--on-terracotta);
		font-size: 10px;
		font-weight: 700;
		line-height: 16px;
		text-align: center;
	}

	@media (width >= 768px) {
		.bottombar {
			display: none;
		}
	}
</style>
