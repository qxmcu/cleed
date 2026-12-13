<!--
  Ship Friday (build-spec › Key user flow 7, all times IST): entries open Friday 00:00 and close
  Sunday 23:59; results on Monday 10:00. Builders who gave 2 helpful full reviews that week
  enter automatically with the first build they post in the window.
-->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Illustration from '#lib/components/Illustration.svelte';
	import ResultsList from '#lib/components/ship/ResultsList.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const b = $derived(data.board);
</script>

<svelte:head><title>Ship Friday · cleed.</title></svelte:head>

<div class="sf">
	<header>
		<div class="art"><Illustration name="ship-friday" size="sm" /></div>
		<div>
			<h1>Ship Friday</h1>
			<p class="muted">
				A weekly launch board. Entries open Friday 00:00 and close Sunday 23:59 IST (UTC+5:30);
				results come out Monday 10:00.
			</p>
		</div>
	</header>

	{#if data.failed || !b}
		<EmptyState
			illustration="server-error"
			title="Couldn’t load Ship Friday"
			text="Something went wrong on our side. Try again in a moment."
		>
			{#snippet action()}<Button href="/ship-friday">Try again</Button>{/snippet}
		</EmptyState>
	{:else}
		<section class="how" aria-labelledby="how-title">
			<h2 id="how-title">How to enter</h2>
			<ol>
				<li>Give 2 helpful full reviews this week (the author marks them Helpful).</li>
				<li>
					Post a build between Friday 00:00 and Sunday 23:59 IST (UTC+5:30). It enters by itself.
				</li>
				<li>One build per person. Votes from accounts under 7 days old don’t count.</li>
			</ol>
			{#if !data.signedIn}
				<p class="note">
					<Button href="/signin?next=/ship-friday" size="sm">Sign in to take part</Button>
				</p>
			{:else if b.mine}
				<p class="note" role="status">
					{#if b.mine.entered}
						You’re in this week.
					{:else if !b.mine.isBuilder}
						Ship Friday is for Builders. <a href="/verify-builder">Get the Builder badge</a>.
					{:else if b.mine.helpful >= b.mine.needed}
						You’re eligible: {b.mine.helpful} helpful reviews this week. {b.open
							? 'Post a build to enter.'
							: 'Post a build from Friday to enter.'}
					{:else}
						{b.mine.helpful} of {b.mine.needed} helpful reviews this week.
						<a href="/?tab=latest">Find a build to review</a>.
					{/if}
				</p>
			{/if}
		</section>

		<section aria-labelledby="week-title">
			<h2 id="week-title">This week · {b.label}</h2>
			{#if b.entries.length}
				<p class="muted">
					{b.entries.length}
					{b.entries.length === 1 ? 'entry' : 'entries'} so far, in the order they launched.
				</p>
				<ResultsList entries={b.entries} label="This week’s entries" top={0} />
			{:else}
				<p class="muted">
					{b.open
						? 'No entries yet. Be the first to launch.'
						: 'Entries open Friday 00:00 IST (UTC+5:30).'}
				</p>
			{/if}
		</section>

		<section aria-labelledby="last-title">
			{#if b.latest}
				<h2 id="last-title">Latest results · {b.latest.label}</h2>
				<ResultsList entries={b.latest.results} label="Top 5" />
				<p><a href="/ship-friday/{b.latest.week}">See all launches</a></p>
			{:else}
				<h2 id="last-title">Results</h2>
				<EmptyState
					illustration="ship-friday"
					title="First Ship Friday is coming. Be on it."
					headingLevel={3}
				/>
			{/if}
		</section>

		{#if b.past.length > 1}
			<section aria-labelledby="past-title">
				<h2 id="past-title">Past weeks</h2>
				<ul class="past">
					{#each b.past as w (w.week)}
						<li><a href="/ship-friday/{w.week}">{w.label}</a></li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
</div>

<style>
	.sf {
		display: grid;
		gap: var(--space-6);
		padding: var(--space-4) 0 var(--space-7);
		min-width: 0;
	}

	header {
		display: flex;
		gap: var(--space-4);
		align-items: center;
	}

	.art {
		flex: none;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	h2 {
		margin: 0 0 var(--space-3);
		font-family: var(--font-heading);
		font-size: var(--text-small-heading);
	}

	.muted {
		margin: 0 0 var(--space-3);
		color: var(--muted);
	}

	.how {
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.how ol {
		margin: 0;
		padding-left: var(--space-5);
		display: grid;
		gap: var(--space-2);
	}

	.note {
		margin: var(--space-3) 0 0;
	}

	.past {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.past a {
		display: inline-flex;
		min-height: 44px;
		align-items: center;
	}

	@media (width <= 767px) {
		header {
			align-items: flex-start;
		}
	}
</style>
