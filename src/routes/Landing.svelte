<!--
  Landing page for signed-out visitors (build-spec › Landing): hero, Ship Friday proof,
  how it works, portfolio preview (labelled Example), glass-box moderation, promises,
  latest 5 posts. The footer comes from the app shell.
-->
<script lang="ts">
	import { ArrowRight } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Illustration from '#lib/components/Illustration.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import PostCard from '#lib/components/PostCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { EXAMPLE_PROFILE as ex } from '#lib/shared/example-profile.ts';
	import BuildCard from '#lib/components/BuildCard.svelte';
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
	const GLASS = ['AI labels with reasons', 'Humans decide', 'Public modlog'];
	const PROMISES = [
		'Never sell your data',
		'Never train AI on your work',
		'Export anytime',
		'Open source'
	];
</script>

<div class="landing">
	<section class="hero" aria-labelledby="hero-title">
		<div class="copy">
			<h1 id="hero-title">Launch what you build. Get real feedback.</h1>
			<p class="sub">
				A portfolio and community for builders. Kind by design, AI-moderated in the open.
			</p>
			<Button variant="primary" href="/signin">Sign in to start</Button>
		</div>
		<div class="art"><Illustration name="hero" size="lg" /></div>
	</section>

	<section aria-labelledby="sf-title" class="block">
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
		<h2 id="how-title">How it works</h2>
		<ol class="steps">
			{#each STEPS as s, i (s.ill)}
				<li>
					<Illustration name={s.ill} size="sm" />
					<span class="num" aria-hidden="true">{i + 1}</span>
					<span>{s.text}</span>
				</li>
			{/each}
		</ol>
	</section>

	<section aria-labelledby="ex-title" class="block">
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

	<section aria-labelledby="glass-title" class="block split">
		<Illustration name="glass-box" size="sm" />
		<div>
			<h2 id="glass-title">Glass-box moderation</h2>
			<ul class="points">
				{#each GLASS as g (g)}<li>{g}</li>{/each}
			</ul>
			<a class="more" href="/modlog">
				See the modlog <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
			</a>
		</div>
	</section>

	<section aria-labelledby="promise-title" class="block">
		<h2 id="promise-title">Our promises</h2>
		<ul class="promises">
			{#each PROMISES as p (p)}<li>{p}</li>{/each}
		</ul>
	</section>

	<section aria-labelledby="latest-title" class="block">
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
</div>

<style>
	.sf-top {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
		grid-template-columns: minmax(0, 1fr);
	}

	@media (width >= 768px) {
		.sf-top {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}

	.landing {
		display: grid;
		gap: var(--space-7);
		padding: var(--space-5) 0 var(--space-7);
		max-width: 960px;
		min-width: 0;
		margin: 0 auto;
	}

	.landing > :global(*) {
		min-width: 0;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		line-height: var(--leading-heading);
		margin: 0;
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		line-height: var(--leading-heading);
		margin: 0 0 var(--space-4);
	}

	p {
		margin: 0;
	}

	.hero {
		display: grid;
		gap: var(--space-5);
		align-items: center;
	}

	.copy {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
	}

	.sub,
	.muted {
		color: var(--muted);
	}

	.art {
		justify-self: center;
		max-width: 100%;
	}

	.art :global(svg) {
		max-width: 100%;
		height: auto;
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

	.split {
		display: grid;
		gap: var(--space-4);
		align-items: center;
	}

	.points,
	.promises {
		margin: 0 0 var(--space-3);
		padding-left: var(--space-5);
		display: grid;
		gap: var(--space-2);
	}

	.promises {
		list-style: none;
		padding: 0;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
	}

	.promises li {
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-weight: 600;
	}

	.more {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--tap);
		color: var(--terracotta-text);
	}

	.posts {
		display: grid;
		gap: var(--space-3);
	}

	@media (width >= 768px) {
		.hero {
			grid-template-columns: 1.2fr 1fr;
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

		.split {
			grid-template-columns: auto 1fr;
		}
	}
</style>
