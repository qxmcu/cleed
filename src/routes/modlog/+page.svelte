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
		<label>Month <input name="month" type="month" value={data.month} /></label>
		<label>Action <input name="action" value={page.url.searchParams.get('action') ?? ''} /></label>
		<Button type="submit" variant="primary">Filter</Button>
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
		{:else}<li>No moderation actions found.</li>{/each}
	</ul>
	{#if data.cursor}<a href={nextPage}>Next page</a>{/if}
</section>

<style>
	.modlog,
	label,
	ul {
		display: grid;
		gap: var(--space-3);
	}

	form,
	li {
		display: flex;
		align-items: end;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	input {
		min-height: 44px;
		padding: var(--space-2);
		border: 0;
		color: var(--paper);
		background: var(--raised);
	}

	ul {
		list-style: none;
		padding: 0;
	}

	dl,
	li {
		padding: var(--space-3);
		background: var(--surface);
		border-radius: var(--radius-card);
	}

	dd {
		margin: 0;
	}
</style>
