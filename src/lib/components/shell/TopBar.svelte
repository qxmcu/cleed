<!--
  Top bar (all sizes). Left: wordmark (≥768) or c. mark (phone). Centre: search (≥768) or a
  search icon (phone). Right: Sign in, or New menu + bell + avatar menu.
-->
<script lang="ts">
	import {
		ClipboardList,
		Search,
		Bell,
		Plus,
		User,
		Bookmark,
		Settings,
		CircleHelp,
		LogOut,
		Shield,
		Gavel,
		MessageCircle
	} from '@lucide/svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import { badgeCount } from '#lib/shared/format.ts';
	import Logo from '../Logo.svelte';
	import Avatar from '../Avatar.svelte';
	import Button from '../Button.svelte';
	import Menu, { type MenuItem } from '../Menu.svelte';
	import SearchField from './SearchField.svelte';
	import BellPanel from './BellPanel.svelte';
	import { NEW_ITEMS, signInHref } from './nav.ts';

	type Props = { user: ShellUser | null; path: string; csrfToken: string; focused?: boolean };
	let { user, path, csrfToken, focused = false }: Props = $props();

	let bellOpen = $state(false);

	const avatarItems = $derived<MenuItem[]>(
		user
			? [
					{ id: 'profile', label: 'Profile', href: `/@${user.handle}`, icon: User },
					{ id: 'bookmarks', label: 'Bookmarks', href: '/bookmarks', icon: Bookmark },
					{ id: 'forms', label: 'Feedback forms', href: '/forms', icon: ClipboardList },
					{ id: 'settings', label: 'Settings', href: '/settings', icon: Settings },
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
		if (id === 'signout') document.querySelector<HTMLFormElement>('#signout-form')?.requestSubmit();
	}
</script>

<header class="topbar" class:member={!!user && !focused} class:focused>
	<div class="inner">
		{#if focused}
			<!-- Onboarding: the wordmark is not a link, and nothing else is offered. -->
			<span class="brand"><Logo variant="wordmark" height={20} /></span>
		{:else}
			<a class="brand" href="/" aria-label="cleed. home">
				<span class="wide"><Logo variant="wordmark" height={20} /></span>
				<span class="narrow"><Logo variant="mark" height={20} /></span>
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
					<Button size="sm" variant="ghost" href={signInHref(path)}>Sign in</Button>
				{/if}
			</div>
		{/if}
	</div>
</header>

<style>
	.topbar {
		position: sticky;
		top: 0;
		z-index: var(--z-sticky);
		border-bottom: 1px solid var(--rule);
		background: var(--canvas);
	}

	/* Uses the page's column variables (set on the shell frame) so search lines up with content. */
	.inner {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		max-width: calc(var(--page-max, 1080px) + 2 * var(--page-pad, var(--space-4)));
		height: var(--topbar-height);
		margin: 0 auto;
		padding: 0 var(--page-pad, var(--space-4));
	}

	.topbar:not(.member) .inner {
		max-width: calc(1080px + 2 * var(--page-pad, var(--space-4)));
	}

	/* Onboarding: the wordmark lines up with the form column below it. */
	.topbar.focused .inner {
		display: flex;
		max-width: calc(var(--max-form) + 2 * var(--page-pad, var(--space-4)));
	}

	.brand {
		display: inline-flex;
		align-items: center;
		min-width: var(--tap);
		min-height: var(--tap);
		color: var(--text);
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

	.right {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		margin-left: auto;
	}

	.icon-btn {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border-radius: var(--radius-button);
		color: var(--muted);
	}

	.icon-btn:hover {
		background: var(--hover);
		color: var(--text);
	}

	.icon-btn:active {
		background: var(--pressed);
	}

	.icon-btn[aria-current='page'] {
		color: var(--text);
	}

	button.icon-btn {
		border: 0;
		background: transparent;
		font: inherit;
		cursor: pointer;
	}

	.bell-wrap {
		position: relative;
	}

	.count {
		position: absolute;
		top: 7px;
		right: 5px;
		display: grid;
		place-items: center;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: var(--radius-sm);
		background: var(--accent);
		color: var(--on-accent);
		font-size: 10px;
		font-weight: 650;
		line-height: 1;
	}

	.right :global(.new-trigger) {
		gap: var(--space-1);
		min-height: var(--control-sm);
		margin-right: var(--space-2);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--text);
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.right :global(.new-trigger:hover) {
		background: var(--hover);
	}

	.right :global(.avatar-trigger) {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		padding: 0;
		border-radius: var(--radius-button);
	}

	@media (width >= 768px) {
		.inner {
			display: grid;
			grid-template-columns: auto minmax(0, 1fr) auto;
			gap: var(--space-5);
		}

		.right {
			margin-left: 0;
		}

		.wide,
		.search-wide,
		.new-wide {
			display: flex;
		}

		.bell-wide {
			display: grid;
		}

		.narrow,
		.search-narrow {
			display: none;
		}

		.search-wide {
			max-width: 560px;
		}

		.topbar:not(.member) .search-wide {
			justify-self: center;
			width: 100%;
			max-width: 480px;
		}
	}

	@media (width >= 1200px) {
		.member .inner {
			grid-template-columns: var(--nav-col) var(--main-col) var(--rail-col);
			gap: var(--page-gap);
			justify-content: center;
		}

		.member .search-wide {
			max-width: none;
		}

		.member .right {
			justify-content: flex-end;
		}

		/* A collapsed sidebar is too narrow for the wordmark: show the mark. */
		:global([data-nav='collapsed']) .member .wide {
			display: none;
		}

		:global([data-nav='collapsed']) .member .narrow {
			display: inline-flex;
		}
	}
</style>
