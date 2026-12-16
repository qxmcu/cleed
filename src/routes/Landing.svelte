<!--
  Landing page for signed-out visitors. Eight short sections, in this order: hero, portfolio,
  structured feedback, Ship Friday, fair by design, the promise strip, Built on Cleed and the
  final call to action. The full feature list lives on /features. The footer comes from the
  app shell.

  Real data only: Ship Friday shows a leaderboard only when this week has 3 or more real
  entries (otherwise one line and its illustration), and Built on Cleed is hidden unless 3
  posts qualify (see src/lib/server/content/landing.ts). Nothing here is an example.

  Motion: the hero words rise and the collage drifts (CSS only). Sections fade up as they
  enter the viewport and their cut-paper scene assembles; background shapes drift at
  different speeds as the page scrolls. Without JavaScript everything is visible and static;
  with reduced motion nothing moves. Scroll offset reaches CSS as --sy through CSSOM, because
  the page CSP allows no style attributes.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { ArrowRight } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Illustration from '#lib/components/Illustration.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import HeroCollage from '#lib/components/landing/HeroCollage.svelte';
	import FeatureScene, { type SceneName } from '#lib/components/landing/FeatureScene.svelte';
	import type { LandingShipFridayEntry, ShowcaseItem } from '#lib/server/content/landing.ts';

	type Props = {
		shipFriday: { week: string; entries: LandingShipFridayEntry[] } | null;
		showcase: ShowcaseItem[] | null;
	};
	let { shipFriday, showcase }: Props = $props();

	let root: HTMLDivElement;
	/** True once hydrated: hidden-until-revealed styles apply only then. */
	let js = $state(false);
	/** Scenes whose section has scrolled into view (they assemble once, then drift). */
	let seen = $state<Partial<Record<SceneName, boolean>>>({});
	/** Reduced motion: every scene is drawn from the start, nothing assembles. */
	let still = $state(false);
	const sceneOn = (name: SceneName) => !js || still || !!seen[name];

	onMount(() => {
		js = true;
		const html = document.documentElement;
		const reduce =
			matchMedia('(prefers-reduced-motion: reduce)').matches ||
			html.dataset.reduceMotion === 'true';
		still = reduce;

		const reveal = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue;
					const el = e.target as HTMLElement;
					el.classList.add('in');
					const scene = el.dataset.scene as SceneName | undefined;
					if (scene) seen[scene] = true;
					reveal.unobserve(el);
				}
			},
			{ rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
		);
		root.querySelectorAll('[data-reveal]').forEach((el) => reveal.observe(el));

		let frame = 0;
		const paint = () => {
			frame = 0;
			root.style.setProperty('--sy', String(Math.round(scrollY)));
		};
		const onScroll = () => {
			if (!frame) frame = requestAnimationFrame(paint);
		};
		if (!reduce) {
			addEventListener('scroll', onScroll, { passive: true });
			paint();
		}

		return () => {
			reveal.disconnect();
			removeEventListener('scroll', onScroll);
			if (frame) cancelAnimationFrame(frame);
		};
	});
</script>

<div class="landing" class:js bind:this={root}>
	<div class="floaters" aria-hidden="true">
		<span class="fl fl-1"></span>
		<span class="fl fl-2"></span>
		<span class="fl fl-3"></span>
		<span class="fl fl-4"></span>
	</div>

	<section class="hero" aria-labelledby="hero-title">
		<div class="copy">
			<h1 id="hero-title">
				<span class="w">Show</span> <span class="w">what</span> <span class="w">you’ve</span>
				<span class="w accent">built.</span>
			</h1>
			<p class="sub">Real feedback from builders. No ads, no clout games.</p>
			<div class="cta">
				<Button variant="primary" href="/signin">Join free</Button>
				<Button href="/discover">See what’s being built</Button>
			</div>
		</div>
		<div class="art"><HeroCollage /></div>
	</section>

	<section class="duo" aria-labelledby="portfolio-title" data-reveal data-scene="portfolio">
		<div class="text">
			<p class="kicker">Portfolio</p>
			<h2 id="portfolio-title">Your work, on one page.</h2>
			<p class="line">
				Your builds, your shipping record and your career in one portfolio you can share or save as
				a PDF.
			</p>
		</div>
		<div class="pic tilt-a"><FeatureScene name="portfolio" on={sceneOn('portfolio')} /></div>
	</section>

	<section class="duo flip" aria-labelledby="feedback-title" data-reveal data-scene="feedback">
		<div class="text">
			<p class="kicker">Structured feedback</p>
			<h2 id="feedback-title">Feedback that helps.</h2>
			<p class="line">
				Every build is reviewed on Idea, Design, Execution and Usefulness, with a straight answer to
				“Would you use it?”
			</p>
		</div>
		<div class="pic tilt-b"><FeatureScene name="feedback" on={sceneOn('feedback')} /></div>
	</section>

	<section
		class="duo sf"
		class:board={!!shipFriday}
		aria-labelledby="sf-title"
		data-reveal
		data-scene="ship-friday"
	>
		<div class="text">
			<p class="kicker">Every week</p>
			<h2 id="sf-title">Ship Friday</h2>
			{#if shipFriday}
				<p class="line">This week’s launches, ranked by the people who use them.</p>
				<a class="more" href="/ship-friday">
					See the full board <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
				</a>
			{:else}
				<p class="line">Every Friday, share what you shipped.</p>
			{/if}
		</div>
		{#if shipFriday}
			<ol class="leaderboard" aria-label="This week’s Ship Friday entries">
				{#each shipFriday.entries as e (e.url)}
					<li>
						<span class="pos" aria-hidden="true">{e.position}</span>
						<span class="entry">
							<a href={e.url}>{e.name}</a>
							<span class="by">by @{e.builder}</span>
						</span>
					</li>
				{/each}
			</ol>
		{:else}
			<div class="pic tilt-a">
				<FeatureScene name="ship-friday" on={sceneOn('ship-friday')} />
			</div>
		{/if}
	</section>

	<section class="fair" aria-labelledby="fair-title" data-reveal>
		<Illustration name="glass-box" size="sm" />
		<div>
			<h2 id="fair-title">Fair by design.</h2>
			<p class="line">
				Every moderation decision is on a public log, every decision can be appealed, and people
				make the final call.
			</p>
			<a class="more" href="/modlog">
				Read the modlog <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
			</a>
		</div>
	</section>

	<p class="promises" data-reveal>
		<span class="p p0">No ads.</span>
		<span class="p p1">No trackers.</span>
		<span class="p p2">Open source.</span>
		<span class="p p3">Free.</span>
	</p>

	{#if showcase}
		<section class="built" aria-labelledby="built-title" data-reveal>
			<h2 id="built-title">Built on Cleed</h2>
			<ul class="show">
				{#each showcase as item, i (item.id)}
					<li class="item" class:lead={i === 0}>
						<p class="type">{item.type === 'build' ? 'Build' : 'Devlog'}</p>
						<h3><a href={item.url}>{item.title}</a></h3>
						{#if item.blurb}<p class="blurb">{item.blurb}</p>{/if}
						<p class="meta">
							by {item.author.name} (@{item.author.handle})
							{#if item.feedback > 0}
								· {item.feedback}
								{item.type === 'build'
									? item.feedback === 1
										? 'review'
										: 'reviews'
									: item.feedback === 1
										? 'comment'
										: 'comments'}
							{/if}
							{#if item.upvotes > 0}
								· {item.upvotes} {item.upvotes === 1 ? 'upvote' : 'upvotes'}
							{/if}
						</p>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section class="end" aria-labelledby="end-title" data-reveal>
		<Logo variant="wordmark" height={40} />
		<h2 id="end-title">Show what you’ve built.</h2>
		<!-- One solid primary per screen: the hero has it, so this one is the tonal button. -->
		<Button href="/signin">Join free</Button>
		<a class="small-link" href="/features">See all features</a>
	</section>
</div>

<style>
	.landing {
		--sy: 0;

		position: relative;
		display: grid;
		gap: var(--space-8);
		padding: var(--space-5) 0 var(--space-7);
		max-width: 960px;
		min-width: 0;
		margin: 0 auto;

		/* Clip the drifting shapes without making a scroll container. */
		overflow-x: clip;
	}

	.landing > :global(*) {
		min-width: 0;
	}

	.landing > section,
	.landing > .promises {
		position: relative;
		z-index: 1;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		line-height: var(--leading-heading);
		margin: 0;
		overflow-wrap: normal;
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		line-height: var(--leading-heading);
		margin: 0 0 var(--space-3);
		overflow-wrap: normal;
	}

	h3,
	p {
		margin: 0;
	}

	.sub,
	.line {
		color: var(--muted);
	}

	.line {
		max-width: 44ch;
		font-size: var(--text-small-heading);
	}

	.kicker {
		color: var(--accent-text);
		font-size: var(--text-secondary);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		margin-bottom: var(--space-2);
	}

	.more,
	.small-link {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--tap);
		color: var(--accent-text);
	}

	/* ---------- reveal on scroll (only once hydrated) ---------- */
	.js :global([data-reveal]) {
		transition:
			opacity 0.7s var(--ease),
			transform 0.8s var(--ease);
	}

	.js :global([data-reveal]:not(.in)) {
		opacity: 0;
		transform: translateY(32px);
	}

	/* ---------- floating background shapes ---------- */
	.floaters {
		display: none;
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 0;
	}

	.fl {
		position: absolute;
		display: block;
		opacity: 0.35;
		animation: bob 9s ease-in-out infinite alternate;
	}

	.fl-1 {
		top: 140px;
		left: -20px;
		width: 44px;
		height: 44px;
		background: var(--tone-ochre);
		clip-path: polygon(
			50% 0%,
			61% 35%,
			98% 35%,
			68% 57%,
			79% 91%,
			50% 70%,
			21% 91%,
			32% 57%,
			2% 35%,
			39% 35%
		);
		transform: translateY(calc(var(--sy) * -0.3px));
	}

	.fl-2 {
		top: 900px;
		right: -10px;
		width: 60px;
		height: 60px;
		border-radius: var(--radius-full);
		background: var(--tone-blue);
		transform: translateY(calc(var(--sy) * -0.18px));
		animation-duration: 11s;
	}

	.fl-3 {
		top: 1700px;
		left: 2%;
		width: 36px;
		height: 36px;
		background: var(--tone-clay);
		clip-path: polygon(0% 10%, 100% 0%, 60% 100%);
		transform: translateY(calc(var(--sy) * -0.22px));
		animation-direction: alternate-reverse;
	}

	.fl-4 {
		top: 2500px;
		right: 4%;
		width: 40px;
		height: 40px;
		background: var(--tone-olive);
		clip-path: polygon(10% 0%, 100% 12%, 88% 100%, 0% 86%);
		transform: translateY(calc(var(--sy) * -0.12px));
	}

	@keyframes bob {
		from {
			translate: 0 0;
			rotate: -6deg;
		}

		to {
			translate: 0 -24px;
			rotate: 10deg;
		}
	}

	/* ---------- hero ---------- */
	.hero {
		display: grid;
		gap: var(--space-5);
		align-items: center;
		min-height: min(70vh, 640px);
	}

	.copy {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
	}

	.w {
		display: inline-block;
		animation: rise 0.8s var(--ease) both;
	}

	.w:nth-child(2) {
		animation-delay: 0.08s;
	}

	.w:nth-child(3) {
		animation-delay: 0.16s;
	}

	.w:nth-child(4) {
		animation-delay: 0.3s;
	}

	.accent {
		color: var(--accent-text);
	}

	.sub {
		max-width: 40ch;
		font-size: var(--text-small-heading);
		animation: rise 0.8s var(--ease) 0.5s both;
	}

	.cta {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		animation: rise 0.8s var(--ease) 0.65s both;
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(0.6em);
		}

		to {
			opacity: 1;
			transform: none;
		}
	}

	.art {
		justify-self: center;
		width: 100%;
		max-width: 520px;
	}

	/* ---------- text beside a picture ---------- */
	.duo {
		display: grid;
		gap: var(--space-5);
		align-items: center;
	}

	.pic {
		width: 100%;
		max-width: 400px;
		justify-self: center;
		transition: rotate 0.6s var(--ease);
	}

	.js .duo:not(.in) .tilt-a {
		rotate: -4deg;
	}

	.js .duo:not(.in) .tilt-b {
		rotate: 4deg;
	}

	/* ---------- Ship Friday leaderboard (real entries only) ---------- */
	.leaderboard {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
		width: 100%;
		max-width: 440px;
		justify-self: center;
	}

	.leaderboard li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.leaderboard li:nth-child(2) {
		margin-inline-start: var(--space-4);
	}

	.leaderboard li:nth-child(3) {
		margin-inline-start: var(--space-6);
	}

	.pos {
		display: inline-grid;
		place-items: center;
		width: 36px;
		height: 36px;
		border-radius: var(--radius-full);
		background: var(--tone-ochre);
		color: var(--on-accent);
		font-family: var(--font-heading);
		font-weight: 700;
	}

	.leaderboard li:nth-child(2) .pos {
		background: var(--tone-olive);
	}

	.leaderboard li:nth-child(3) .pos {
		background: var(--tone-blue);
	}

	.entry {
		display: grid;
		min-width: 0;
	}

	.entry a {
		font-weight: 600;
		color: var(--text);
		overflow-wrap: anywhere;
	}

	.by {
		color: var(--muted);
		font-size: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	/* ---------- fair by design ---------- */
	.fair {
		display: grid;
		gap: var(--space-4);
		align-items: center;
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background: var(--fill);
	}

	/* ---------- promise strip: one line ---------- */
	.promises {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2) var(--space-5);
		font-family: var(--font-heading);
		font-size: var(--text-section);
		line-height: var(--leading-heading);
		text-align: center;
	}

	.p {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}

	.p::before {
		content: '';
		width: 12px;
		height: 12px;
		clip-path: polygon(8% 0%, 100% 10%, 90% 100%, 0% 88%);
	}

	.p0::before {
		background: var(--accent);
	}

	.p1::before {
		background: var(--tone-ochre);
	}

	.p2::before {
		background: var(--tone-olive);
	}

	.p3::before {
		background: var(--tone-blue);
	}

	/* ---------- Built on Cleed: one lead piece, two beside it ---------- */
	.show {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	.item {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.item.lead {
		position: relative;
		overflow: hidden;
		background: var(--raised);
		padding: var(--space-5);
	}

	/* A cut-paper corner on the lead piece. */
	.item.lead::before {
		content: '';
		position: absolute;
		top: calc(-1 * var(--space-4));
		right: calc(-1 * var(--space-3));
		width: 120px;
		height: 96px;
		background: var(--tone-ochre);
		opacity: 0.85;
		clip-path: polygon(14% 0%, 100% 0%, 100% 100%, 0% 62%);
	}

	.item.lead h3 {
		font-size: var(--text-section);
	}

	.item h3 {
		font-family: var(--font-heading);
		font-size: var(--text-card-title);
		line-height: var(--leading-heading);
		overflow-wrap: anywhere;
	}

	.item h3 a {
		color: var(--text);
	}

	.type {
		color: var(--accent-text);
		font-size: var(--text-caption);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.blurb {
		color: var(--muted);
	}

	.meta {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	/* ---------- final call to action ---------- */
	.end {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-7) var(--space-4);
		text-align: center;
	}

	.end h2 {
		margin: 0;
	}

	.small-link {
		font-size: var(--text-secondary);
	}

	/* ---------- tablet and up: text and picture side by side, alternating ---------- */
	@media (width >= 768px) {
		.floaters {
			display: block;
		}

		.hero {
			grid-template-columns: 1.1fr 1fr;
		}

		h1 {
			font-size: calc(var(--text-page-title) * 1.6);
		}

		.duo {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: var(--space-7);
		}

		.duo.flip .text {
			order: 2;
		}

		.fair {
			grid-template-columns: auto 1fr;
			max-width: 760px;
			justify-self: center;
		}

		.show {
			grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		}

		.item.lead {
			grid-row: span 2;
			align-content: end;
			min-height: 260px;
		}
	}

	/* ---------- desktop: the landing breaks out a little wider than the shell column ---------- */
	@media (width >= 1200px) {
		.landing {
			--wide: min(1160px, calc(100vw - 2 * var(--space-7)));

			width: var(--wide);
			max-width: none;
			margin-inline: calc((100% - var(--wide)) / 2);
		}

		.fl-1 {
			left: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fl,
		.w,
		.sub,
		.cta {
			animation: none;
		}

		.pic {
			transition: none;
		}

		.js .duo:not(.in) .tilt-a,
		.js .duo:not(.in) .tilt-b {
			rotate: none;
		}

		.js :global([data-reveal]:not(.in)) {
			opacity: 1;
			transform: none;
		}
	}
</style>
