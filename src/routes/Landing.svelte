<!--
  Landing page for signed-out visitors (build-spec › Landing): hero, Ship Friday proof,
  how it works, the feature story, portfolio preview (labelled Example), glass-box moderation
  and safety, promises, latest 5 posts. The footer comes from the app shell.

  Motion: the hero collage and the feature marquee are CSS-only. Sections fade up as they
  enter the viewport, and the feature story swaps a sticky cut-paper scene per chapter
  (one scene per chapter on phones). Without JavaScript everything is visible and static;
  with reduced motion nothing moves. Scroll offset reaches CSS as --sy through CSSOM,
  because the page CSP allows no style attributes.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { ArrowRight } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Illustration from '#lib/components/Illustration.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import PostCard from '#lib/components/PostCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import BuildCard from '#lib/components/BuildCard.svelte';
	import HeroCollage from '#lib/components/landing/HeroCollage.svelte';
	import FeatureScene from '#lib/components/landing/FeatureScene.svelte';
	import { CHAPTERS, SAFETY, SMALL_THINGS, PROMISES } from '#lib/components/landing/content.ts';
	import { EXAMPLE_PROFILE as ex } from '#lib/shared/example-profile.ts';
	import type { BuildCardData, PostCardData } from '#lib/shared/view-types.ts';

	type Props = {
		latest: PostCardData[];
		latestError: boolean;
		shipFriday: { week: string; top: { rank: number | null; build: BuildCardData }[] } | null;
	};
	let { latest, latestError, shipFriday }: Props = $props();

	const STEPS = [
		{ ill: 'import', text: 'Import your GitHub' },
		{ ill: 'post', text: 'Post your build' },
		{ ill: 'feedback', text: 'Get structured feedback' }
	] as const;
	const MARQUEE = [
		'Portfolios',
		'Career profiles',
		'Builds',
		'Structured feedback',
		'Devlogs',
		'Project hubs',
		'Build discovery',
		'Leaderboards',
		'Ship Friday',
		'Marks',
		'Communities',
		'Discussions',
		'Private communities',
		'Group chats',
		'Reposts',
		'Quote posts',
		'Photos and GIFs',
		'44 interests',
		'AI slop marks',
		'News',
		'Messages',
		'Trusted colleagues',
		'Teen accounts',
		'Open moderation',
		'Appeals',
		'Telegram and Discord alerts',
		'Search',
		'Data export'
	];

	let root: HTMLDivElement;
	let story: HTMLElement;
	/** True once hydrated: hidden-until-revealed styles apply only then. */
	let js = $state(false);
	/** The chapter crossing the middle of the viewport. */
	let active = $state(0);
	/** Highest chapter reached, so phone scenes stay drawn after they scroll past. */
	let reached = $state(-1);

	onMount(() => {
		js = true;
		const html = document.documentElement;
		const reduce =
			matchMedia('(prefers-reduced-motion: reduce)').matches ||
			html.dataset.reduceMotion === 'true';

		const reveal = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue;
					e.target.classList.add('in');
					reveal.unobserve(e.target);
				}
			},
			{ rootMargin: '0px 0px -8% 0px', threshold: 0.12 }
		);
		root.querySelectorAll('[data-reveal]').forEach((el) => reveal.observe(el));

		const chapters = new IntersectionObserver(
			(entries) => {
				for (const e of entries) {
					if (!e.isIntersecting) continue;
					const i = Number((e.target as HTMLElement).dataset.index);
					active = i;
					if (i > reached) reached = i;
				}
			},
			{ rootMargin: '-40% 0px -40% 0px' }
		);
		story.querySelectorAll('[data-index]').forEach((el) => chapters.observe(el));

		let frame = 0;
		const paint = () => {
			frame = 0;
			root.style.setProperty('--sy', String(Math.round(scrollY)));
			const r = story.getBoundingClientRect();
			const p = Math.min(1, Math.max(0, (innerHeight * 0.5 - r.top) / r.height));
			story.style.setProperty('--story-p', p.toFixed(3));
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
			chapters.disconnect();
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
		<span class="fl fl-5"></span>
		<span class="fl fl-6"></span>
	</div>

	<section class="hero" aria-labelledby="hero-title">
		<div class="copy">
			<h1 id="hero-title">
				<span class="w">Launch</span> <span class="w">what</span> <span class="w">you</span>
				<span class="w">build.</span> <span class="w">Get</span> <span class="w">real</span>
				<span class="w">feedback.</span>
			</h1>
			<p class="sub">
				A portfolio and community for builders. Kind by design, every decision explained.
			</p>
			<div class="cta"><Button variant="primary" href="/signin">Sign in to start</Button></div>
		</div>
		<div class="art"><HeroCollage /></div>
	</section>

	<div class="marquee" aria-hidden="true">
		<ul class="track">
			{#each [...MARQUEE, ...MARQUEE] as m, i (i)}
				<li><span class="dot d{i % 5}"></span>{m}</li>
			{/each}
		</ul>
	</div>

	<section aria-labelledby="sf-title" class="block" data-reveal>
		<h2 id="sf-title">Ship Friday</h2>
		{#if shipFriday?.top.length}
			<ol class="sf-top" aria-label="Ship Friday top 3">
				{#each shipFriday.top as e (e.build.id)}
					<li><BuildCard build={e.build} rank={e.rank ?? undefined} /></li>
				{/each}
			</ol>
			<p><a href="/ship-friday/{shipFriday.week}">See all launches</a></p>
		{:else}
			<EmptyState
				illustration="ship-friday"
				title="First Ship Friday is coming. Be on it."
				headingLevel={3}
			>
				{#snippet action()}
					<Button href="/signin">Sign in</Button>
				{/snippet}
			</EmptyState>
		{/if}
	</section>

	<section aria-labelledby="how-title" class="block">
		<h2 id="how-title" data-reveal>How it works</h2>
		<ol class="steps">
			{#each STEPS as s, i (s.ill)}
				<li data-reveal>
					<Illustration name={s.ill} size="sm" />
					<span class="num" aria-hidden="true">{i + 1}</span>
					<span>{s.text}</span>
				</li>
			{/each}
		</ol>
	</section>

	<section aria-labelledby="story-title" class="story-wrap">
		<header class="story-head" data-reveal>
			<p class="kicker">Everything in one place</p>
			<h2 id="story-title">Made for people who build things.</h2>
		</header>
		<div class="story" bind:this={story}>
			<div class="chapters">
				{#each CHAPTERS as c, i (c.scene)}
					<article
						class="chapter"
						class:current={active === i}
						data-index={i}
						aria-labelledby="ch-{c.scene}"
					>
						<div class="inline-scene">
							<FeatureScene name={c.scene} on={!js || reached >= i} />
						</div>
						<p class="kicker">{c.kicker}</p>
						<h3 id="ch-{c.scene}">{c.title}</h3>
						<p class="body">{c.body}</p>
						<ul class="ticks">
							{#each c.points as p (p)}<li>{p}</li>{/each}
						</ul>
					</article>
				{/each}
			</div>
			<div class="stage" aria-hidden="true">
				<div class="stage-inner">
					<div class="scenes">
						{#each CHAPTERS as c, i (c.scene)}
							<div class="slot" class:shown={active === i}>
								<FeatureScene name={c.scene} on={active === i} />
							</div>
						{/each}
					</div>
					<div class="stage-foot">
						<span class="stage-label">{CHAPTERS[active]?.kicker}</span>
						<ol class="pips">
							{#each CHAPTERS as c, i (c.scene)}
								<li class:lit={i <= active}></li>
							{/each}
						</ol>
					</div>
					<div class="rail"><span class="fill"></span></div>
				</div>
			</div>
		</div>
	</section>

	<section aria-labelledby="ex-title" class="block" data-reveal>
		<h2 id="ex-title">Your portfolio</h2>
		<article class="example" aria-label="Example profile">
			<span class="tag">Example</span>
			<header class="who">
				<Avatar name={ex.name} size={48} decorative />
				<div>
					<p class="name">{ex.name} <Badge kind="builder" /></p>
					<p class="muted">@{ex.handle} · {ex.city}</p>
				</div>
			</header>
			<p>{ex.oneLiner}</p>
			<ul class="career">
				{#each ex.career as c (c.title)}
					<li><span class="muted">{c.kind}</span> {c.title} · {c.org}</li>
				{/each}
			</ul>
			<div class="build">
				<p class="name">{ex.build.name} <span class="status">{ex.build.status}</span></p>
				<p class="muted">{ex.build.oneLiner}</p>
				<p class="muted stack">{ex.build.stack.join(' · ')}</p>
			</div>
		</article>
	</section>

	<section aria-labelledby="glass-title" class="block safety">
		<div class="safety-head" data-reveal>
			<Illustration name="glass-box" size="sm" />
			<div>
				<p class="kicker">Safety</p>
				<h2 id="glass-title">Moderation you can see</h2>
				<p class="muted lead">
					People make the calls, and you can always see what happened and why.
				</p>
			</div>
		</div>
		<ul class="safety-grid">
			{#each SAFETY as s (s.title)}
				<li data-reveal>
					<span class="shape {s.tone}" aria-hidden="true"></span>
					<h3>{s.title}</h3>
					<p class="muted">{s.text}</p>
				</li>
			{/each}
		</ul>
		<a class="more" href="/modlog">
			See the modlog <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
		</a>
	</section>

	<section aria-labelledby="small-title" class="block">
		<h2 id="small-title" data-reveal>And the small things</h2>
		<ul class="small">
			{#each SMALL_THINGS as s (s.title)}
				<li data-reveal>
					<h3>{s.title}</h3>
					<p class="muted">{s.text}</p>
				</li>
			{/each}
		</ul>
	</section>

	<section aria-labelledby="promise-title" class="block">
		<h2 id="promise-title" data-reveal>Our promises</h2>
		<ul class="promises">
			{#each PROMISES as p (p)}<li data-reveal>{p}</li>{/each}
		</ul>
	</section>

	<section aria-labelledby="latest-title" class="block" data-reveal>
		<h2 id="latest-title">Latest from the community</h2>
		{#if latestError}
			<p class="muted" role="alert">Couldn’t load posts right now. Try again in a minute.</p>
		{:else if latest.length === 0}
			<p class="muted">Nothing posted yet.</p>
		{:else}
			<div class="posts">
				{#each latest as post (post.id)}
					<PostCard {post} signedIn={false} matureMode="hidden" headingLevel={3} />
				{/each}
			</div>
		{/if}
	</section>

	<section aria-labelledby="end-title" class="end" data-reveal>
		<h2 id="end-title">Your next build deserves an audience.</h2>
		<p class="muted">Free, open source, and kind by design.</p>
		<Button href="/signin">Sign in to start</Button>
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

		/* Clip the drifting shapes without making a scroll container (keeps the stage sticky). */
		overflow-x: clip;
	}

	.landing > :global(*) {
		min-width: 0;
	}

	.landing > section,
	.landing > .marquee {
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
		margin: 0 0 var(--space-4);
		overflow-wrap: normal;
	}

	h3 {
		margin: 0;
	}

	p {
		margin: 0;
	}

	.sub,
	.muted {
		color: var(--muted);
	}

	.kicker {
		color: var(--terracotta-text);
		font-size: var(--text-secondary);
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		margin-bottom: var(--space-2);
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

	.steps :global(li:nth-child(2)),
	.safety-grid :global(li:nth-child(3n + 2)),
	.small :global(li:nth-child(3n + 2)),
	.promises :global(li:nth-child(even)) {
		transition-delay: 0.1s;
	}

	.steps :global(li:nth-child(3)),
	.safety-grid :global(li:nth-child(3n)),
	.small :global(li:nth-child(3n)) {
		transition-delay: 0.2s;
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
		background: var(--ochre);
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
		background: var(--dusty-blue);
		transform: translateY(calc(var(--sy) * -0.18px));
		animation-duration: 11s;
	}

	.fl-3 {
		top: 1700px;
		left: 2%;
		width: 36px;
		height: 36px;
		background: var(--clay);
		clip-path: polygon(0% 10%, 100% 0%, 60% 100%);
		transform: translateY(calc(var(--sy) * -0.22px));
		animation-direction: alternate-reverse;
	}

	.fl-4 {
		top: 2600px;
		right: 4%;
		width: 40px;
		height: 40px;
		background: var(--olive);
		clip-path: polygon(10% 0%, 100% 12%, 88% 100%, 0% 86%);
		transform: translateY(calc(var(--sy) * -0.12px));
	}

	.fl-5 {
		top: 3600px;
		left: -8px;
		width: 52px;
		height: 52px;
		border-radius: var(--radius-full);
		background: var(--terracotta);
		transform: translateY(calc(var(--sy) * -0.2px));
		animation-duration: 12s;
	}

	.fl-6 {
		top: 4600px;
		right: 0;
		width: 34px;
		height: 34px;
		background: var(--ochre);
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
		transform: translateY(calc(var(--sy) * -0.25px));
		animation-direction: alternate-reverse;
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
		animation-delay: 0.06s;
	}

	.w:nth-child(3) {
		animation-delay: 0.12s;
	}

	.w:nth-child(4) {
		animation-delay: 0.18s;
	}

	.w:nth-child(5) {
		animation-delay: 0.36s;
	}

	.w:nth-child(6) {
		animation-delay: 0.42s;
	}

	.w:nth-child(7) {
		animation-delay: 0.48s;
		color: var(--terracotta-text);
	}

	.sub {
		max-width: 46ch;
		font-size: var(--text-small-heading);
		animation: rise 0.8s var(--ease) 0.6s both;
	}

	.cta {
		animation: rise 0.8s var(--ease) 0.75s both;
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
		max-width: 480px;
	}

	/* ---------- marquee (an intentional carousel) ---------- */
	.marquee {
		overflow: hidden;
		margin-top: calc(-1 * var(--space-6));
	}

	.track {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		gap: var(--space-3);
		width: max-content;
		animation: slide 60s linear infinite;
	}

	.track li {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-4);
		border-radius: var(--radius-full);
		background: var(--fill);
		font-size: var(--text-secondary);
		font-weight: 600;
		white-space: nowrap;
	}

	.dot {
		width: 10px;
		height: 10px;
		border-radius: var(--radius-full);
	}

	.d0 {
		background: var(--terracotta);
	}

	.d1 {
		background: var(--ochre);
	}

	.d2 {
		background: var(--olive);
	}

	.d3 {
		background: var(--dusty-blue);
	}

	.d4 {
		background: var(--clay);
	}

	@keyframes slide {
		to {
			transform: translateX(-50%);
		}
	}

	/* ---------- Ship Friday and how it works ---------- */
	.sf-top {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
		grid-template-columns: minmax(0, 1fr);
	}

	.steps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-4);
	}

	.steps li {
		display: grid;
		grid-template-columns: auto auto 1fr;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-weight: 600;
	}

	.num {
		display: inline-grid;
		place-items: center;
		width: 28px;
		height: 28px;
		border-radius: var(--radius-full);
		background: var(--fill);
		font-size: var(--text-secondary);
	}

	/* ---------- feature story ---------- */
	.story-head h2 {
		font-size: var(--text-page-title);
		max-width: 18ch;
	}

	.chapters {
		display: grid;
		gap: var(--space-8);
	}

	.chapter {
		display: grid;
		gap: var(--space-3);
		align-content: center;
	}

	.chapter h3 {
		font-family: var(--font-heading);
		font-size: var(--text-card-title);
		line-height: var(--leading-heading);
	}

	.chapter .body {
		color: var(--muted);
	}

	.inline-scene {
		max-width: 360px;
		margin-bottom: var(--space-3);
	}

	.ticks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.ticks li {
		position: relative;
		padding-left: var(--space-5);
		font-size: var(--text-secondary);
	}

	.ticks li::before {
		content: '';
		position: absolute;
		left: 0;
		top: 0.45em;
		width: 10px;
		height: 10px;
		background: var(--olive);
		clip-path: polygon(0% 20%, 100% 0%, 80% 100%, 10% 90%);
	}

	.stage {
		display: none;
	}

	/* ---------- example profile ---------- */
	.example {
		position: relative;
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.tag {
		position: absolute;
		top: var(--space-3);
		right: var(--space-3);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-full);
		background: var(--ochre);
		color: var(--on-accent);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.who {
		display: flex;
		gap: var(--space-3);
		align-items: center;
	}

	.name {
		font-weight: 600;
		display: flex;
		gap: var(--space-2);
		align-items: center;
		flex-wrap: wrap;
	}

	.career {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-secondary);
	}

	.build {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	.status {
		font-size: var(--text-caption);
		color: var(--olive-text);
	}

	.stack {
		font-family: var(--font-code);
		font-size: var(--text-caption);
	}

	/* ---------- safety ---------- */
	.safety {
		display: grid;
		gap: var(--space-5);
	}

	.safety-head {
		display: grid;
		gap: var(--space-4);
		align-items: center;
	}

	.safety-head h2 {
		margin-bottom: var(--space-2);
	}

	.lead {
		max-width: 52ch;
	}

	.safety-grid,
	.small {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
		grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
	}

	.safety-grid li,
	.small li {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.safety-grid h3,
	.small h3 {
		font-size: var(--text-body);
	}

	.small p,
	.safety-grid p {
		font-size: var(--text-secondary);
	}

	.shape {
		width: 22px;
		height: 22px;
		clip-path: polygon(8% 0%, 100% 10%, 90% 100%, 0% 88%);
		transition: rotate 0.4s var(--ease);
	}

	.safety-grid li:hover .shape {
		rotate: 12deg;
	}

	.shape.terracotta {
		background: var(--terracotta);
	}

	.shape.ochre {
		background: var(--ochre);
	}

	.shape.olive {
		background: var(--olive);
	}

	.shape.blue {
		background: var(--dusty-blue);
	}

	.shape.clay {
		background: var(--clay);
	}

	.more {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--tap);
		color: var(--terracotta-text);
		justify-self: start;
	}

	/* ---------- promises, latest, end ---------- */
	.promises {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	}

	.promises li {
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-weight: 600;
	}

	.posts {
		display: grid;
		gap: var(--space-3);
	}

	.end {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-7) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		text-align: center;
	}

	.end h2 {
		margin: 0;
		max-width: 20ch;
	}

	/* ---------- tablet and up ---------- */
	@media (width >= 768px) {
		/* Phones skip the background shapes: each chapter already has its own scene. */
		.floaters {
			display: block;
		}

		.hero {
			grid-template-columns: 1.1fr 1fr;
		}

		h1 {
			font-size: calc(var(--text-page-title) * 1.4);
		}

		.sf-top {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		.steps {
			grid-template-columns: repeat(3, 1fr);
		}

		.steps li {
			grid-template-columns: auto 1fr;
			grid-template-rows: auto auto;
			justify-items: start;
		}

		.steps li :global(svg) {
			grid-column: 1 / -1;
		}

		.safety-head {
			grid-template-columns: auto 1fr;
		}

		.safety-grid,
		.small {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}

		/* The story: chapters scroll on the left, one sticky stage swaps scenes on the right. */
		.story {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
			gap: var(--space-6);
		}

		.chapters {
			gap: 0;
		}

		.chapter {
			min-height: 72vh;
			padding: var(--space-6) 0;

			/* Inactive chapters step back to the muted text colour, not transparency, so every
			   chapter keeps AA contrast. */
			color: var(--muted);
			transition: color 0.4s var(--ease);
		}

		.chapter.current,
		.landing:not(.js) .chapter {
			color: var(--paper);
		}

		.inline-scene {
			display: none;
		}

		.stage {
			display: block;
		}

		.stage-inner {
			position: sticky;

			/* Centred in the viewport, but never under the top bar. */
			top: max(calc(var(--topbar-height) + var(--space-5)), calc(50vh - 240px));
			display: grid;
			gap: var(--space-4);
			padding: var(--space-5);
			border-radius: var(--radius-card);
			background: var(--fill);
		}

		.scenes {
			display: grid;
		}

		.slot {
			grid-area: 1 / 1;
			opacity: 0;
			transform: scale(0.96);
			transition:
				opacity 0.45s var(--ease),
				transform 0.6s var(--ease);
		}

		.slot.shown {
			opacity: 1;
			transform: none;
		}

		.stage-foot {
			display: flex;
			justify-content: space-between;
			align-items: center;
			gap: var(--space-3);
		}

		.stage-label {
			font-family: var(--font-heading);
			font-size: var(--text-small-heading);
		}

		.pips {
			list-style: none;
			margin: 0;
			padding: 0;
			display: flex;
			gap: var(--space-1);
		}

		.pips li {
			width: 18px;
			height: 6px;
			border-radius: var(--radius-full);
			background: var(--selected);
			transition: background-color 0.3s var(--ease);
		}

		.pips li.lit {
			background: var(--terracotta);
		}

		.rail {
			height: 4px;
			border-radius: var(--radius-full);
			background: var(--selected);
			overflow: hidden;
		}

		.fill {
			display: block;
			height: 100%;
			background: var(--ochre);
			transform-origin: left center;
			transform: scaleX(var(--story-p, 0));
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

		.safety-grid,
		.small {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fl,
		.track {
			animation: none;
		}

		.track {
			flex-wrap: wrap;
			width: auto;
		}

		.track li:nth-child(n + 29) {
			display: none;
		}

		.js :global([data-reveal]:not(.in)) {
			opacity: 1;
			transform: none;
		}
	}
</style>
