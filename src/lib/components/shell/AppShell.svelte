<!--
  The shell around every page (spec: Layout and navigation).
  < 768: top bar + single column (max 640) + bottom bar + footer.
  768–1199: top bar + collapsible icon nav + centre column.
  ≥ 1200: top bar + left nav (240) + centre (640) + right rail (300).
  The footer shows on phones and on signed-out pages. One global banner slot sits at the
  top of the centre column.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { ShellUser } from '#lib/shared/view-types.ts';
	import type { Theme } from '#lib/shared/theme.ts';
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
		theme: Theme;
		csrfToken: string;
		banner?: Snippet;
		rail?: Snippet;
		children: Snippet;
		hideBottomBar?: boolean;
		/** Feed pages only (home, community feed, news): the right rail of rotating cards. */
		showRail?: boolean;
		/** Admin pages: the centre column takes the full width (spec: admin tables full width). */
		wide?: boolean;
	};
	let {
		user,
		path,
		theme = $bindable(),
		csrfToken,
		banner,
		rail,
		children,
		hideBottomBar = false,
		showRail = false,
		wide = false
	}: Props = $props();
	// Signed out (landing, sign-in, public pages): no app navigation until the visitor signs in.
	const bare = $derived(!user);
</script>

<a class="skip" href="#main">Skip to content</a>
<OldBrowserBanner />
<TopBar {user} {path} {csrfToken} bind:theme />
<OfflineBar />

<div class="body" class:signed-out={!user} class:bare class:no-rail={!showRail} class:wide>
	{#if !bare}<div class="nav-col"><LeftNav {user} {path} /></div>{/if}
	<main id="main" tabindex="-1">
		{#if banner}<div class="banner-slot">{@render banner()}</div>{/if}
		{@render children()}
	</main>
	{#if !bare && showRail}
		<div class="rail-col"><RightRail signedIn={!!user} {path} children={rail} /></div>
	{/if}
</div>

<div class="footer-wrap" class:always={!user || !showRail} class:bare><Footer /></div>
{#if !bare}<BottomBar {user} {path} hidden={hideBottomBar} />{/if}
<Toaster />
{#if user && (user.isAdmin || user.modOf.length)}<ModSheet />{/if}

<style>
	.skip {
		position: absolute;
		top: var(--space-2);
		left: var(--space-2);
		z-index: calc(var(--z-sticky) + 1);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-button);
		background: var(--raised);
		color: var(--paper);
		transform: translateY(-200%);
	}

	.skip:focus-visible {
		transform: none;
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
		max-width: calc(var(--nav-width) + 640px + var(--rail-width) + 2 * var(--space-7));
		margin: 0 auto;
		padding: var(--space-4) var(--space-4)
			calc(var(--bottombar-height) + var(--space-5) + env(safe-area-inset-bottom));
	}

	main {
		display: grid;
		align-content: start;
		gap: var(--space-4);
		width: 100%;
		max-width: 640px;
		min-width: 0;
		margin: 0 auto;
	}

	main:focus {
		outline: none;
	}

	.body.bare {
		padding-bottom: var(--space-5);
	}

	.body.bare main {
		max-width: 960px;
	}

	.footer-wrap.bare {
		padding-bottom: env(safe-area-inset-bottom);
	}

	.nav-col,
	.rail-col {
		display: none;
	}

	.footer-wrap {
		padding-bottom: calc(var(--bottombar-height) + env(safe-area-inset-bottom));
	}

	@media (width >= 768px) {
		.body {
			grid-template-columns: auto minmax(0, 1fr);
			padding: var(--space-5);
		}

		.body.bare {
			grid-template-columns: minmax(0, 1fr);
		}

		.nav-col {
			display: block;
		}

		/* Tablet: the rail's cards sit below the feed. */
		.rail-col {
			display: block;
			grid-column: 2;
		}

		.body.wide main {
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
		.body {
			grid-template-columns: var(--nav-width) minmax(0, 640px) var(--rail-width);
			justify-content: center;
			gap: var(--space-7);
		}

		.rail-col {
			grid-column: 3;
			grid-row: 1;
		}

		.body.no-rail {
			grid-template-columns: var(--nav-width) minmax(0, 640px);
		}

		.body.wide {
			grid-template-columns: var(--nav-width) minmax(0, 1fr);
			max-width: none;
		}

		/* Signed out there is no nav column. Kept last so it wins over .no-rail and .wide,
		   which have the same specificity; otherwise the page lands in the 240 px nav track. */
		.body.bare {
			grid-template-columns: minmax(0, 1fr);
			max-width: calc(960px + 2 * var(--space-5));
		}
	}
</style>
