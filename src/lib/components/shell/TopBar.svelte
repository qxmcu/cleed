<!--
  Top bar (all sizes). Left: wordmark (≥768) or c. mark (phone). Centre: search (≥768) or a
  search icon (phone). Right: Sign in, or New menu + bell + avatar menu.
-->
<script lang="ts">
	import {
		Search,
		Bell,
		Plus,
		User,
		Bookmark,
		Settings,
		Keyboard,
		CircleHelp,
		LogOut,
		Shield,
		Gavel,
		SunMoon,
		MessageCircle,
		Heart
	} from '@lucide/svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import { badgeCount } from '#lib/shared/format.ts';
	import type { Theme } from '#lib/shared/theme.ts';
	import Logo from '../Logo.svelte';
	import Avatar from '../Avatar.svelte';
	import Button from '../Button.svelte';
	import Menu, { type MenuItem } from '../Menu.svelte';
	import Dialog from '../Dialog.svelte';
	import ThemeSwitch from '../ThemeSwitch.svelte';
	import SearchField from './SearchField.svelte';
	import BellPanel from './BellPanel.svelte';
	import { NEW_ITEMS, signInHref } from './nav.ts';

	type Props = { user: ShellUser | null; path: string; theme: Theme; csrfToken: string };
	let { user, path, theme = $bindable(), csrfToken }: Props = $props();

	let shortcuts = $state(false);
	let bellOpen = $state(false);
	let themeOpen = $state(false);

	const avatarItems = $derived<MenuItem[]>(
		user
			? [
					{ id: 'profile', label: 'Profile', href: `/@${user.handle}`, icon: User },
					{ id: 'bookmarks', label: 'Bookmarks', href: '/bookmarks', icon: Bookmark },
					{ id: 'settings', label: 'Settings', href: '/settings', icon: Settings },
					{ id: 'theme', label: 'Theme', icon: SunMoon },
					{ id: 'support', label: 'Support Cleed', href: '/support', icon: Heart },
					{ id: 'shortcuts', label: 'Keyboard shortcuts', icon: Keyboard },
					{ id: 'help', label: 'Help and legal', href: '/legal', icon: CircleHelp },
					...(user.isAdmin
						? [{ id: 'admin', label: 'Admin', href: '/admin', icon: Shield, separatorBefore: true }]
						: []),
					...(user.modOf.length
						? [
								{
									id: 'mod',
									label: 'Mod queues',
									href: `/c/${user.modOf[0]!.slug}/mod`,
									icon: Gavel,
									separatorBefore: !user.isAdmin
								}
							]
						: []),
					{ id: 'signout', label: 'Sign out', icon: LogOut, separatorBefore: true }
				]
			: []
	);

	function onAvatar(id: string) {
		if (id === 'shortcuts') shortcuts = true;
		else if (id === 'theme') themeOpen = true;
		else if (id === 'signout')
			document.querySelector<HTMLFormElement>('#signout-form')?.requestSubmit();
	}
</script>

<header class="topbar">
	<a class="brand" href="/" aria-label="cleed. home">
		<span class="wide"><Logo variant="wordmark" height={24} /></span>
		<span class="narrow"><Logo variant="mark" height={24} /></span>
	</a>

	<div class="search-wide"><SearchField /></div>

	<div class="right">
		<a class="icon-btn search-narrow" href="/search" aria-label="Search">
			<Search size={20} strokeWidth={1.5} />
		</a>
		{#if user}
			<span class="new-wide">
				<Menu label="New" items={NEW_ITEMS.map((i) => ({ ...i }))} triggerClass="new-trigger">
					{#snippet trigger()}<Plus size={16} strokeWidth={1.5} /> New{/snippet}
				</Menu>
			</span>
			<a
				class="icon-btn chat"
				href="/messages"
				aria-current={path.startsWith('/messages') ? 'page' : undefined}
			>
				<MessageCircle size={20} strokeWidth={1.5} aria-hidden="true" />
				{#if user.dmUnread}<span class="count" aria-hidden="true">
						{badgeCount(user.dmUnread)}
					</span>{/if}
				<span class="visually-hidden">
					Messages{user.dmUnread ? `, ${user.dmUnread} unread` : ''}
				</span>
			</a>
			<span class="bell-wrap bell-wide">
				<button
					type="button"
					class="icon-btn bell"
					aria-expanded={bellOpen}
					aria-current={path.startsWith('/notifications') ? 'page' : undefined}
					onclick={(e) => {
						e.stopPropagation();
						bellOpen = !bellOpen;
					}}
				>
					<Bell size={20} strokeWidth={1.5} aria-hidden="true" />
					{#if user.unread}<span class="count" aria-hidden="true">
							{badgeCount(user.unread)}
						</span>{/if}
					<span class="visually-hidden">
						Notifications{user.unread ? `, ${user.unread} unread` : ''}
					</span>
				</button>
				<BellPanel open={bellOpen} onclose={() => (bellOpen = false)} />
			</span>
			<Menu
				label="Account menu"
				items={avatarItems}
				onselect={onAvatar}
				triggerClass="avatar-trigger"
			>
				{#snippet trigger()}<Avatar
						name={user.name}
						src={user.avatarUrl}
						size={32}
						decorative
					/>{/snippet}
			</Menu>
			<form id="signout-form" method="post" action="/auth/signout" hidden>
				<input type="hidden" name="_csrf" value={csrfToken} />
			</form>
		{:else}
			<Button size="sm" href={signInHref(path)}>Sign in</Button>
		{/if}
	</div>
</header>

<Dialog bind:open={shortcuts} title="Keyboard shortcuts" size="sm" confirmLabel="Close">
	<dl class="keys">
		<dt><kbd>/</kbd></dt>
		<dd>Search</dd>
		<dt><kbd>Esc</kbd></dt>
		<dd>Close a dialog or menu</dd>
	</dl>
</Dialog>
<Dialog bind:open={themeOpen} title="Theme" size="sm" confirmLabel="Done">
	<ThemeSwitch bind:theme />
</Dialog>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: var(--z-sticky);
		display: flex;
		align-items: center;
		gap: var(--space-4);
		height: var(--topbar-height);
		padding: 0 var(--space-4);
		border-bottom: 1px solid var(--rule);
		background: var(--ink);
	}

	.brand {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		color: var(--paper);
	}

	.wide,
	.search-wide,
	.new-wide,
	.bell-wide {
		display: none;
	}

	.narrow {
		display: inline-flex;
	}

	.search-wide {
		flex: 1;
		justify-content: center;
	}

	.right {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin-left: auto;
	}

	.icon-btn {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border-radius: var(--radius-button);
		color: var(--paper);
	}

	.icon-btn:hover {
		background: var(--hover);
	}

	.icon-btn:active {
		background: var(--pressed);
	}

	button.icon-btn {
		border: 0;
		background: transparent;
		font: inherit;
		cursor: pointer;
	}

	.icon-btn:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.bell-wrap {
		position: relative;
	}

	.count {
		position: absolute;
		top: 6px;
		right: 4px;
		display: grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 4px;
		border-radius: var(--radius-full);
		background: var(--terracotta);
		color: var(--on-terracotta);
		font-size: 11px;
		font-weight: 700;
	}

	.right :global(.new-trigger) {
		padding: 0 var(--space-3);
		background: var(--fill);
		color: var(--paper);
		font-weight: 500;
	}

	.right :global(.avatar-trigger) {
		padding: 0;
		border-radius: var(--radius-full);
	}

	@media (width >= 768px) {
		.topbar {
			padding: 0 var(--space-5);
		}

		.wide,
		.search-wide,
		.new-wide,
		.bell-wide {
			display: flex;
		}

		.bell-wide {
			display: grid;
		}

		.narrow,
		.search-narrow {
			display: none;
		}
	}

	.keys {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-2) var(--space-4);
		margin: 0;
	}

	.keys dd {
		margin: 0;
	}

	kbd {
		padding: 2px var(--space-2);
		border-radius: var(--radius-input);
		background: var(--fill);
		font-family: var(--font-code);
		font-size: var(--text-caption);
	}
</style>
