<!--
  Settings frame. Pages so far: profile, sign-in methods, notifications, connections, preferences, privacy and safety, your data,
  delete account;
  phones see the list at /settings, desktop shows it beside the page.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';

	let { children }: { children: Snippet } = $props();
	const PAGES = [
		{ href: '/settings/profile', label: 'Profile' },
		{ href: '/settings/sign-in', label: 'Sign-in methods' },
		{ href: '/settings/sessions', label: 'Sessions' },
		{ href: '/settings/notifications', label: 'Notifications' },
		{ href: '/settings/messages', label: 'Messages' },
		{ href: '/settings/connections', label: 'Connections' },
		{ href: '/settings/preferences', label: 'Preferences' },
		{ href: '/settings/privacy', label: 'Privacy and safety' },
		{ href: '/settings/data', label: 'Your data' },
		{ href: '/settings/delete', label: 'Delete account' }
	];
	const atIndex = $derived(page.url.pathname === '/settings');
</script>

<div class="settings" class:index={atIndex}>
	<nav aria-label="Settings">
		<h1 class="nav-title">Settings</h1>
		<ul>
			{#each PAGES as p (p.href)}
				<li>
					<a href={p.href} aria-current={page.url.pathname === p.href ? 'page' : undefined}>
						{p.label}
					</a>
				</li>
			{/each}
		</ul>
	</nav>
	<div class="content">{@render children()}</div>
</div>

<style>
	.settings {
		display: grid;
		gap: var(--space-5);
		min-width: 0;
		padding: var(--space-3) 0 var(--space-7);
	}

	.nav-title {
		margin: 0 0 var(--space-3);
		font-size: var(--text-page-title);
	}

	/* Phones: the index is a plain list of rows. */
	ul {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	li {
		border-bottom: 1px solid var(--rule);
	}

	a {
		position: relative;
		display: flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-3);
		color: var(--text);
		text-decoration: none;
	}

	a:hover {
		background: var(--hover);
	}

	a:active {
		background: var(--pressed);
	}

	a[aria-current='page'] {
		background: var(--surface);
	}

	a[aria-current='page']::before {
		position: absolute;
		top: 8px;
		bottom: 8px;
		left: 0;
		width: 2px;
		background: var(--accent);
		content: '';
	}

	a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: -2px;
	}

	.content {
		min-width: 0;
	}

	/* Phones: the list is its own page; each settings page shows alone. */
	.settings:not(.index) nav {
		display: none;
	}

	@media (width >= 768px) {
		.settings {
			grid-template-columns: 180px minmax(0, 1fr);
			gap: var(--space-6);
			align-items: start;
		}

		.settings:not(.index) nav {
			display: block;
		}

		.nav-title {
			font-size: var(--text-section);
		}

		ul {
			gap: 2px;
			border-top: 0;
		}

		li {
			border-bottom: 0;
		}

		a {
			min-height: var(--control);
			color: var(--muted);
			font-size: var(--text-secondary);
		}

		a:hover,
		a[aria-current='page'] {
			color: var(--text);
		}
	}

	@media (width >= 768px) and (pointer: coarse) {
		a {
			min-height: var(--tap);
		}
	}
</style>
