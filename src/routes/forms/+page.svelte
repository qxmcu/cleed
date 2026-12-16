<!-- Your feedback forms: one row each with its build, answer count and state. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Feedback forms · cleed.</title></svelte:head>

<section class="forms" aria-labelledby="forms-title">
	<div class="head">
		<h1 id="forms-title">Feedback forms</h1>
		<Button variant="primary" href="/forms/new">New form</Button>
	</div>
	<p class="lede">
		Ask people about your build with your own questions, share the link anywhere, then turn the
		answers into a report.
	</p>
	{#if data.failed}
		<EmptyState title="Couldn’t load your forms" text="Reload the page to try again." />
	{:else if !data.items.length}
		<EmptyState title="No forms yet" text="Make one for any build you’ve posted.">
			{#snippet action()}<Button href="/forms/new">New form</Button>{/snippet}
		</EmptyState>
	{:else}
		<ul class="rows">
			{#each data.items as f (f.id)}
				<li>
					<a class="title" href="/forms/{f.id}">{f.title}</a>
					<span class="meta">
						{f.build.name} · {f.responseCount}
						{f.responseCount === 1 ? 'answer' : 'answers'} · {f.status === 'open'
							? 'Open'
							: 'Closed'}
						· <RelativeTime at={f.createdAt} />
					</span>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.forms {
		display: grid;
		gap: var(--space-4);
		width: 100%;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	.lede {
		margin: 0;
		color: var(--muted);
	}

	.rows {
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.rows li {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	.title {
		font-weight: 600;
		text-decoration: none;
	}

	.title:hover {
		text-decoration: underline;
	}

	.meta {
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
