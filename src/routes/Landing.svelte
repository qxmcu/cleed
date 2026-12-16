<!--
  Landing page for signed-out visitors: a plain description of what Cleed is, one Join button,
  then short rows for Features, Reviews and Moderation. The footer comes from the app shell.

  Real data only: Built on Cleed shows only when 3 or more real posts qualify (see
  src/lib/server/content/landing.ts), and Ship Friday only when SHOW_SHIP_FRIDAY is on and the
  week has 3 or more real entries. Nothing here is an example. No scroll effects.
-->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { SHOW_SHIP_FRIDAY } from '#lib/shared/features.ts';
	import type { LandingShipFridayEntry, ShowcaseItem } from '#lib/server/content/landing.ts';

	type Props = {
		shipFriday: { week: string; entries: LandingShipFridayEntry[] } | null;
		showcase: ShowcaseItem[] | null;
	};
	let { shipFriday, showcase }: Props = $props();

	const FEATURES = [
		{
			term: 'Builds',
			text: 'A page for each project: what it does, its links and stack, who made it, and where it stands, from idea to launched.'
		},
		{
			term: 'Feedback',
			text: 'Reviews on a build follow the same short form, so you can compare them. Builders can also send their own feedback form with custom questions, then get an AI summary of the answers to share.'
		},
		{
			term: 'Devlogs',
			text: 'Short posts about progress on a build. They collect on the build’s page in order, so the history stays in one place.'
		},
		{
			term: 'Portfolio',
			text: 'Your builds, devlogs and work history on one profile. Share it as a link or save it as a PDF. Work history can be filled in from your LinkedIn data export.'
		},
		{
			term: 'Communities',
			text: 'Groups around a topic, each with its own rules and moderators, for discussions and questions.'
		},
		{
			term: 'News',
			text: 'A page of builder news gathered from public sources, with links to the originals.'
		}
	];
	const SCALES = ['Idea', 'Design', 'Execution', 'Usefulness'];

	const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
</script>

<div class="landing">
	<section class="intro" aria-labelledby="intro-title">
		<h1 id="intro-title">Cleed is a place to share what you’re building and get feedback on it.</h1>
		<p>
			Post a project and other builders can rate it and say what they’d change. Your profile keeps
			everything you’ve posted, so you can send it to people as a portfolio.
		</p>
		<p>
			It’s free and there are no ads. You need to be 14 or older, and if you’re under 18 a parent
			has to say yes.
		</p>
		<div class="join"><Button variant="primary" href="/signin">Join Cleed</Button></div>
		<p class="how">Sign in with GitHub, Google, Discord or GitLab.</p>
	</section>

	<section class="lrow" aria-labelledby="features-title">
		<h2 id="features-title">Features</h2>
		<div class="row-body">
			<dl class="features">
				{#each FEATURES as f (f.term)}
					<div>
						<dt>{f.term}</dt>
						<dd>{f.text}</dd>
					</div>
				{/each}
			</dl>
		</div>
	</section>

	<section class="lrow" aria-labelledby="reviews-title">
		<h2 id="reviews-title">Reviews</h2>
		<div class="row-body">
			<p>
				Every review answers the same five questions. Reviewers can add written notes too. For
				anything else, a builder can make a feedback form with their own questions and share the
				link.
			</p>
			<div
				class="specimen"
				role="img"
				aria-label="The review form: four ratings from 1 to 5 and a Yes, Maybe or No answer"
			>
				{#each SCALES as label (label)}
					<div class="scale" aria-hidden="true">
						<span>{label}</span>
						<span class="dots">
							{#each [1, 2, 3, 4, 5] as n (n)}<span>{n}</span>{/each}
						</span>
					</div>
				{/each}
				<div class="scale" aria-hidden="true">
					<span>Would you use it?</span>
					<span class="opts"><span>Yes</span><span>Maybe</span><span>No</span></span>
				</div>
			</div>
		</div>
	</section>

	<section class="lrow" aria-labelledby="mod-title">
		<h2 id="mod-title">Moderation</h2>
		<div class="row-body">
			<p>
				Moderation decisions are listed on a public log with the reason for each one. Anyone
				affected can appeal, and a person makes the final call.
			</p>
			<a class="more" href="/modlog">Read the moderation log</a>
		</div>
	</section>

	{#if SHOW_SHIP_FRIDAY && shipFriday}
		<section class="lrow" aria-labelledby="sf-title">
			<h2 id="sf-title">Ship Friday</h2>
			<div class="row-body">
				<p>This week’s launches, ranked by the people who use them.</p>
				<ol class="board" aria-label="This week’s Ship Friday entries">
					{#each shipFriday.entries as e (e.url)}
						<li>
							<span class="pos" aria-hidden="true">{e.position}</span>
							<a href={e.url}>{e.name}</a>
							<span class="by">@{e.builder}</span>
						</li>
					{/each}
				</ol>
				<a class="more" href="/ship-friday">See the full board</a>
			</div>
		</section>
	{/if}

	{#if showcase}
		<section class="lrow built" aria-labelledby="built-title">
			<h2 id="built-title">Built on Cleed</h2>
			<div class="row-body wide">
				<ul class="blocks">
					{#each showcase as item (item.id)}
						<li>
							<a class="block" href={item.url}>
								<span class="face">
									{#if item.blurb}<span class="blurb">{item.blurb}</span>{/if}
									<span class="type">{item.type === 'build' ? 'Build' : 'Devlog'}</span>
								</span>
								<span class="title">{item.title}</span>
								<span class="meta">
									{item.author.name}{#if item.feedback > 0}
										· {item.type === 'build'
											? count(item.feedback, 'review', 'reviews')
											: count(item.feedback, 'comment', 'comments')}{/if}{#if item.upvotes > 0}
										· {count(item.upvotes, 'upvote', 'upvotes')}{/if}
								</span>
							</a>
						</li>
					{/each}
				</ul>
			</div>
		</section>
	{/if}
</div>

<style>
	.landing {
		display: grid;
		gap: var(--space-7);
		min-width: 0;
		padding: var(--space-6) 0 var(--space-5);
	}

	.landing > :global(*) {
		min-width: 0;
	}

	.intro {
		display: grid;
		gap: var(--space-4);
		max-width: var(--max-text);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
		line-height: 1.2;
		letter-spacing: var(--tracking-title);
		text-wrap: balance;
	}

	.intro p {
		max-width: 60ch;
		margin: 0;
		color: var(--muted);
		font-size: 16px;
	}

	.intro p + p {
		margin-top: calc(-1 * var(--space-2));
	}

	.join {
		margin-top: var(--space-2);
	}

	.join :global(.btn) {
		min-height: 48px;
		padding: 0 var(--space-7);
		font-size: var(--text-body);
	}

	.intro .how {
		margin: 0;
		font-size: var(--text-secondary);
	}

	.lrow {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-4);
		border-top: 1px solid var(--rule);
	}

	.lrow > h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	.row-body {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		max-width: var(--max-text);
	}

	.row-body.wide {
		max-width: none;
	}

	.row-body > p {
		margin: 0;
		color: var(--muted);
	}

	.more {
		justify-self: start;
		font-size: var(--text-secondary);
	}

	.features {
		display: grid;
		margin: 0;
	}

	.features > div {
		display: grid;
		gap: 2px;
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	.features > div:first-child {
		padding-top: 0;
	}

	.features > div:last-child {
		padding-bottom: 0;
		border-bottom: 0;
	}

	dt {
		font-weight: 600;
	}

	dd {
		margin: 0;
		color: var(--muted);
	}

	.specimen {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
	}

	.scale {
		display: grid;
		grid-template-columns: 128px minmax(0, 1fr);
		align-items: center;
		gap: var(--space-3);
		font-size: var(--text-secondary);
	}

	.dots,
	.opts {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.dots span,
	.opts span {
		display: inline-grid;
		place-items: center;
		min-width: 26px;
		height: 26px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-caption);
		font-variant-numeric: tabular-nums;
	}

	.opts span {
		padding: 0 var(--space-3);
	}

	@media (width < 400px) {
		.scale {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-1);
		}
	}

	.board {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.board li {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}

	.pos {
		width: 2ch;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.by {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.blocks {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.block {
		display: grid;
		align-content: start;
		gap: var(--space-2);
		color: inherit;
		text-decoration: none;
	}

	.face {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		gap: var(--space-4);
		min-height: 140px;
		padding: var(--space-4);
		overflow: hidden;
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--surface);
		color: var(--text);
		font-size: var(--text-secondary);
		line-height: 1.55;
		overflow-wrap: anywhere;
	}

	.blurb {
		display: -webkit-box;
		overflow: hidden;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 5;
		line-clamp: 5;
	}

	.block:hover .face {
		border-color: var(--rule-strong);
	}

	.type,
	.meta {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.title {
		font-family: var(--font-heading);
		font-size: var(--text-small-heading);
		font-weight: 600;
		letter-spacing: -0.01em;
		overflow-wrap: anywhere;
	}

	.block:hover .title {
		text-decoration: underline;
		text-decoration-color: var(--accent-text);
		text-decoration-thickness: 1px;
		text-underline-offset: 3px;
	}

	@media (width >= 768px) {
		.landing {
			padding-top: var(--space-7);
		}

		.lrow {
			grid-template-columns: 200px minmax(0, 1fr);
			gap: var(--space-6);
		}

		.blocks {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}

		/* Tablets: the three blocks need the full width, so the heading sits above them. */
		.lrow.built {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-4);
		}

		.face {
			aspect-ratio: 4 / 3;
		}
	}

	@media (width >= 1200px) {
		.lrow,
		.lrow.built {
			grid-template-columns: 280px minmax(0, 1fr);
			gap: var(--space-6);
		}
	}
</style>
