<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import Button from '#lib/components/Button.svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();
	const date = (time: number) =>
		new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'UTC' }).format(time);
	const clean = (value: string) =>
		value === 'dm_access' ? 'opened reported messages' : value.replaceAll('_', ' ');
	const nextPage = $derived.by(() => {
		const params = new SvelteURLSearchParams(page.url.search);
		if (data.cursor) params.set('cursor', data.cursor);
		return '?' + params;
	});
</script>

<svelte:head><title>Moderation log · cleed.</title></svelte:head>

<section class="modlog">
	<h1>Moderation log</h1>
	<form method="GET">
		<label><span>Month</span> <input name="month" type="month" value={data.month} /></label>
		<label>
			<span>Action</span>
			<input name="action" value={page.url.searchParams.get('action') ?? ''} />
		</label>
		<Button type="submit">Filter</Button>
	</form>
	{#if data.stats}
		<h2>Monthly summary</h2>
		<dl>
			<dt>Actions</dt>
			<dd>{data.stats.total}</dd>
			<dt>AI flags overturned</dt>
			<dd>
				{data.stats.flagged
					? Math.round((100 * data.stats.overturned) / data.stats.flagged) + '%'
					: '—'}
			</dd>
			<dt>Median time to act</dt>
			<dd>{data.stats.median === null ? '—' : Math.round(data.stats.median / 60_000) + ' min'}</dd>
		</dl>
	{/if}
	<ul>
		{#each data.items as item, i (i)}
			<li>
				<time datetime={new Date(item.created_at).toISOString()}>{date(item.created_at)}</time>
				<strong>{clean(item.action)}</strong>
				{#if item.rule}<span>{clean(item.rule)}</span>{/if}
				{#if item.ai_flagged}<span>AI flagged first</span>{/if}
				{#if item.appeal_status}<span>Appeal · {item.appeal_status}</span>{/if}
				{#if item.self_review}<span>Reviewed by the same moderator</span>{/if}
			</li>
		{:else}<li class="none">No moderation actions found.</li>{/each}
	</ul>
	{#if data.cursor}<a href={nextPage}>Next page</a>{/if}
</section>

<style>
	.modlog {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		padding-top: var(--space-2);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	h2 {
		margin: var(--space-2) 0 0;
		font-size: var(--text-small-heading);
	}

	form {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--space-3);
	}

	label {
		display: grid;
		gap: var(--space-1);
	}

	label span {
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 550;
	}

	input {
		min-height: var(--control);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
		font-size: var(--text-secondary);
	}

	input:focus {
		border-color: var(--accent-text);
		outline: none;
	}

	/* Three figures side by side: each term sits above its value. */
	dl {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		grid-auto-flow: column;
		grid-template-rows: auto auto;
		margin: 0;
		border-top: 1px solid var(--rule);
		border-bottom: 1px solid var(--rule);
	}

	dt {
		padding: var(--space-3) var(--space-3) 0 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	dd {
		margin: 0;
		padding: 2px var(--space-3) var(--space-3) 0;
		font-family: var(--font-heading);
		font-size: var(--text-card-title);
		font-weight: 600;
	}

	ul {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--space-1) var(--space-3);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
		font-size: var(--text-secondary);
	}

	li time,
	li span {
		color: var(--muted);
	}

	li strong {
		font-weight: 550;
	}

	.none {
		color: var(--muted);
	}

	@media (pointer: coarse) {
		input {
			min-height: var(--tap);
		}
	}
</style>
