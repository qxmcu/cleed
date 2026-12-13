<script lang="ts">
	import FeedbackCard from '#lib/components/build/FeedbackCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import ReportDialog from '#lib/components/ReportDialog.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import { api } from '#lib/client/api.ts';
	import { sendReport } from '#lib/client/post-actions.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { FeedbackItem } from '#lib/server/content/feedback.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let extra = $state<FeedbackItem[]>([]);
	let cursor = $state<string | null>(null);
	$effect.pre(() => {
		extra = [];
		cursor = data.nextCursor;
	});
	const items = $derived([...data.items, ...extra]);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	let reportOpen = $state(false);
	let reportId = $state<string | null>(null);

	const base = $derived(`${data.build.url.replace(/\/[^/]*$/, '')}/feedback`);
	const href = (sort: string, rating: number | null) =>
		`${base}?sort=${sort}${rating ? `&rating=${rating}` : ''}`;

	async function more() {
		if (!cursor) return;
		loading = true;
		moreError = null;
		const q = `sort=${data.sort}&cursor=${encodeURIComponent(cursor)}${data.rating ? `&rating=${data.rating}` : ''}`;
		const res = await api<{ items: FeedbackItem[]; nextCursor: string | null }>(
			`/builds/${data.build.id}/feedback?${q}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		extra = [...extra, ...res.data.items];
		cursor = res.data.nextCursor;
	}
</script>

<svelte:head><title>Feedback on {data.build.name} · cleed.</title></svelte:head>

<div class="page">
	<a class="back" href={data.build.url}>← {data.build.name}</a>
	<h1>All feedback</h1>
	<p class="muted">{data.summary.count} {data.summary.count === 1 ? 'review' : 'reviews'}</p>

	{#if data.hidden && !items.length}
		<EmptyState
			illustration="empty-builds"
			title="Feedback is private"
			text="The builder keeps feedback private. Only the count is shown."
		/>
	{:else}
		<div class="controls">
			<Tabs
				label="Sort feedback"
				variant="segmented"
				active={data.sort}
				tabs={[
					{ id: 'helpful', label: 'Most helpful', href: href('helpful', data.rating) },
					{ id: 'newest', label: 'Newest', href: href('newest', data.rating) },
					{ id: 'lowest', label: 'Lowest rating', href: href('lowest', data.rating) }
				]}
			/>
			<Tabs
				label="Filter by rating"
				variant="segmented"
				active={data.rating ? String(data.rating) : 'all'}
				tabs={[
					{ id: 'all', label: 'All', href: href(data.sort, null) },
					...[5, 4, 3, 2, 1].map((n) => ({
						id: String(n),
						label: `${n}★`,
						href: href(data.sort, n)
					}))
				]}
			/>
		</div>

		{#if !items.length}
			<EmptyState
				illustration="empty-builds"
				title={data.rating ? 'No reviews with that rating' : 'No feedback yet'}
				body={data.rating ? 'Try another rating.' : 'Be the first to review this build.'}
			/>
		{:else}
			<div class="list">
				{#each items as item (item.id)}
					<FeedbackCard
						{item}
						isAuthor={data.isAuthor}
						signedIn={data.signedIn}
						onreport={(id) => {
							reportId = id;
							reportOpen = true;
						}}
					/>
				{/each}
			</div>
			<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
		{/if}
	{/if}
</div>

{#if reportId}
	<ReportDialog
		bind:open={reportOpen}
		target="feedback"
		reasons={REPORT_REASONS.map((r) => ({ value: r.id, label: r.label }))}
		onsubmit={({ reason, note }) => sendReport(`feedback:${reportId}`, reason, note)}
	/>
{/if}

<style>
	.page {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		max-width: var(--max-text);
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.back {
		color: var(--muted);
	}

	.controls {
		display: grid;
		gap: var(--space-3);
	}

	.list {
		display: grid;
		gap: var(--space-3);
	}
</style>
