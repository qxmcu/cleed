<!--
  The shell around every page (spec: Layout and navigation).
  < 768: top bar + one column + bottom bar + footer.
  768–1199: top bar + icon sidebar (expandable) + centre column.
  ≥ 1200: top bar + sidebar (collapsible to icons) + centre column + right rail on feed pages.
  The top bar uses the same columns as the page, so search lines up with the content.
  Signed-out pages (landing, sign-in, public pages) get the top bar and footer only.
  Focused pages (onboarding) get the logo alone: no navigation, search, banners or footer, so
  nothing on the page leads out of the flow.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import { NAV_COOKIE, saveNavPref, type NavPrefs } from '#lib/shared/nav-prefs.ts';
	import TopBar from './TopBar.svelte';
	import LeftNav from './LeftNav.svelte';
	import BottomBar from './BottomBar.svelte';
	import RightRail from './RightRail.svelte';
	import Footer from './Footer.svelte';
	import Toaster from '../Toaster.svelte';
	import OfflineBar from '../OfflineBar.svelte';
	import OldBrowserBanner from '../OldBrowserBanner.svelte';
	import ModSheet from '../mod/ModSheet.svelte';

	type Props = {
		user: ShellUser | null;
		path: string;
		csrfToken: string;
		nav?: NavPrefs;
		banner?: Snippet;
		rail?: Snippet;
		children: Snippet;
		hideBottomBar?: boolean;
		/** Feed pages only (home, community feed, news): the right rail. */
		showRail?: boolean;
		/** Admin and messages: the centre column takes the rail's width too. */
		wide?: boolean;
		/** Onboarding: the logo alone, with no way out of the flow. */
		focused?: boolean;
	};
	let {
		user,
		path,
		csrfToken,
		nav = { collapsed: false, expanded: false, communitiesClosed: false },
		banner,
		rail,
		children,
		hideBottomBar = false,
		showRail = false,
		wide = false,
		focused = false
	}: Props = $props();
	// Signed out, or mid-onboarding: no app navigation.
	const bare = $derived(!user || focused);

	// 'collapsed' = icons at every width, 'expanded' = labels at every width, unset = by width.
	let navMode = $derived<'auto' | 'collapsed' | 'expanded'>(
		nav.collapsed ? 'collapsed' : nav.expanded ? 'expanded' : 'auto'
	);
	// Wide screens show labels by default, tablets show icons; a toggle pins the other way.
	function toggleNav() {
		const wideScreen = window.matchMedia('(width >= 1200px)').matches;
		const open = navMode === 'expanded' || (navMode === 'auto' && wideScreen);
		navMode = open ? 'collapsed' : 'expanded';
		saveNavPref(NAV_COOKIE, navMode);
	}
</script>

<a class="skip" href="#main">Skip to content</a>
<OldBrowserBanner />
<div class="frame" class:signed-out={bare} data-nav={navMode}>
	<TopBar {user} {path} {csrfToken} {focused} />
	<OfflineBar />

	<div class="body" class:bare class:rail={!bare && showRail} class:wide>
		{#if !bare}
			<div class="nav-col">
				<LeftNav
					{user}
					{path}
					mode={navMode}
					communitiesClosed={nav.communitiesClosed}
					ontoggle={toggleNav}
				/>
			</div>
		{/if}
		<main id="main" tabindex="-1">
			{#if banner && !focused}<div class="banner-slot">{@render banner()}</div>{/if}
			{@render children()}
		</main>
		{#if !bare && showRail}
			<div class="rail-col"><RightRail signedIn={!!user} {path} children={rail} /></div>
		{/if}
	</div>

	{#if !focused}<div class="footer-wrap" class:always={bare} class:bare><Footer /></div>{/if}
</div>
{#if !bare}<BottomBar {user} {path} hidden={hideBottomBar} />{/if}
<Toaster />
{#if user && (user.isAdmin || user.modOf.length)}<ModSheet />{/if}

<style>
	.skip {
		position: absolute;
		top: var(--space-2);
		left: var(--space-2);
		z-index: calc(var(--z-sticky) + 1);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius);
		background: var(--primary);
		color: var(--on-primary);
		font-weight: 600;
		transform: translateY(-200%);
	}

	.skip:focus-visible {
		transform: none;
	}

	/* Column widths, shared with the top bar so search lines up with the page. */
	.frame {
		--nav-col: 0px;
		--main-col: minmax(0, var(--max-feed));
		--rail-col: var(--rail-width);
		--page-gap: var(--space-5);
		--page-pad: var(--space-4);
		--page-max: calc(var(--nav-width) + var(--max-feed) + var(--rail-width) + 2 * var(--space-6));

		min-width: 0;
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--page-gap);
		max-width: calc(var(--page-max) + 2 * var(--page-pad));
		margin: 0 auto;
		padding: var(--space-4) var(--page-pad)
			calc(var(--bottombar-height) + var(--space-5) + env(safe-area-inset-bottom));
	}

	main {
		display: grid;
		align-content: start;
		gap: var(--space-4);
		width: 100%;
		min-width: 0;
	}

	main:focus {
		outline: none;
	}

	.nav-col,
	.rail-col {
		display: none;
	}

	.body.bare {
		max-width: calc(1080px + 2 * var(--page-pad));
		padding-bottom: var(--space-7);
	}

	.footer-wrap {
		padding-bottom: calc(var(--bottombar-height) + env(safe-area-inset-bottom));
	}

	.footer-wrap.bare {
		padding-bottom: env(safe-area-inset-bottom);
	}

	@media (width >= 768px) {
		.frame {
			--nav-col: var(--nav-collapsed);
			--page-pad: var(--space-5);
		}

		.frame[data-nav='expanded'] {
			--nav-col: var(--nav-width);
		}

		.body {
			grid-template-columns: var(--nav-col) minmax(0, 1fr);
			padding-top: var(--space-5);
			padding-bottom: var(--space-7);
		}

		.body.bare {
			grid-template-columns: minmax(0, 1fr);
		}

		.nav-col {
			display: block;
		}

		/* Tablet: the rail sits below the feed. */
		.rail-col {
			display: block;
			grid-column: 2;
		}

		main {
			max-width: var(--max-feed);
		}

		.body.wide main,
		.body.bare main {
			max-width: none;
		}

		.footer-wrap {
			display: none;
			padding-bottom: 0;
		}

		.footer-wrap.always {
			display: block;
		}
	}

	@media (width >= 1200px) {
		.frame {
			--nav-col: var(--nav-width);
			--page-gap: var(--space-6);
			--page-pad: var(--space-6);
		}

		.frame[data-nav='collapsed'] {
			--nav-col: var(--nav-collapsed);
		}

		.body {
			grid-template-columns: var(--nav-col) var(--main-col) var(--rail-col);
			justify-content: center;
		}

		.body.rail .rail-col {
			grid-column: 3;
			grid-row: 1;
		}

		/* Without a rail the page keeps the same left edge; wide pages also take the rail's width. */
		.body:not(.rail) main {
			grid-column: 2;
		}

		.body.wide main {
			grid-column: 2 / 4;
		}

		.body.bare {
			grid-template-columns: minmax(0, 1fr);
		}

		.body.bare main {
			grid-column: 1;
		}
	}
</style>
