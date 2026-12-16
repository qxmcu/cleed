<!--
  Feedback panel on the build page (build-spec › Build page, item 4): the four rating averages as
  small bars, the "Would use it" split, the count and the Give feedback button. While feedback is
  private, others see only the count. Below: the three most helpful reviews and "See all".
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '../Button.svelte';
	import FeedbackCard from './FeedbackCard.svelte';
	import FeedbackDialog from './FeedbackDialog.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '../toast.svelte.ts';
	import type { FeedbackItem, FeedbackSummary } from '#lib/server/content/feedback.ts';

	type Props = {
		buildId: string;
		buildName: string;
		buildUrl: string;
		summary: FeedbackSummary;
		top: FeedbackItem[];
		more: boolean;
		myFeedbackId: string | null;
		canReview: boolean;
		isAuthor: boolean;
		signedIn: boolean;
		signInHref: string;
		onreport: (id: string) => void;
	};
	let {
		buildId,
		buildName,
		buildUrl,
		summary,
		top,
		more,
		myFeedbackId,
		canReview,
		isAuthor,
		signedIn,
		signInHref,
		onreport
	}: Props = $props();

	const items = $derived<FeedbackItem[]>(top);
	let open = $state(false);
	let editing = $state<FeedbackItem | null>(null);

	const RATINGS = [
		['idea', 'Idea'],
		['design', 'Design'],
		['execution', 'Execution'],
		['usefulness', 'Usefulness']
	] as const;
	const would = $derived(summary.wouldUse.yes + summary.wouldUse.maybe + summary.wouldUse.no);
	const pct = (n: number) => (would ? Math.round((n / would) * 100) : 0);

	async function openForm() {
		editing = null;
		if (myFeedbackId) {
			const known = items.find((i) => i.id === myFeedbackId);
			if (known) editing = known;
			else {
				const res = await api<{ items: FeedbackItem[] }>(`/builds/${buildId}/feedback?sort=newest`);
				editing = res.ok ? (res.data.items.find((i) => i.mine) ?? null) : null;
				if (!editing) return void toast('error', 'Your review couldn’t be loaded. Try again.');
			}
		}
		open = true;
	}

	async function saved() {
		await invalidateAll();
		setTimeout(() => (open = false), 1200);
	}
</script>

<section class="panel" aria-labelledby="fb-title">
	<div class="head">
		<h2 id="fb-title">Feedback</h2>
		<span class="muted">{summary.count} {summary.count === 1 ? 'review' : 'reviews'}</span>
	</div>

	{#if !summary.visible}
		<p class="muted">The builder keeps feedback private. Only the count is shown.</p>
	{:else if summary.averages}
		<dl class="bars">
			{#each RATINGS as [k, label] (k)}
				<div class="bar">
					<dt>{label}</dt>
					<dd>
						<svg class="track" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true">
							<rect class="t" width="100" height="6" />
							<rect class="f" width={(summary.averages[k] / 5) * 100} height="6" />
						</svg>
						<span>{summary.averages[k].toFixed(1)}</span>
					</dd>
				</div>
			{/each}
		</dl>
		<p class="would">
			Would use it: <strong>{pct(summary.wouldUse.yes)}% yes</strong> · {pct(summary.wouldUse.maybe)}%
			maybe · {pct(summary.wouldUse.no)}% no
		</p>
	{:else}
		<p class="muted">No feedback yet. Be the first to review it.</p>
	{/if}

	{#if canReview}
		<Button variant="primary" full onclick={openForm}>
			{myFeedbackId ? 'Edit your feedback' : 'Give feedback'}
		</Button>
	{:else if !signedIn}
		<Button variant="primary" full href={signInHref}>Sign in to give feedback</Button>
	{:else if isAuthor}
		<p class="muted">You can't review your own build.</p>
	{/if}

	{#if items.length}
		<div class="list">
			{#each items as item (item.id)}
				<FeedbackCard
					{item}
					{isAuthor}
					{signedIn}
					onedit={openForm}
					{onreport}
				/>
			{/each}
		</div>
	{/if}
	{#if more || (summary.visible && summary.count > items.length)}
		<a class="all" href="{buildUrl.replace(/\/[^/]*$/, '')}/feedback">See all feedback</a>
	{/if}
</section>

<FeedbackDialog bind:open {buildId} {buildName} existing={editing} onsaved={saved} />

<style>
	.panel {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		padding: var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-2);
	}

	h2 {
		margin: 0;
		font-size: var(--text-card-title);
	}

	.muted {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.bars {
		display: grid;
		gap: var(--space-2);
		margin: 0;
	}

	.bar {
		display: grid;
		grid-template-columns: 6.5rem minmax(0, 1fr);
		align-items: center;
		gap: var(--space-3);
	}

	dt {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	dd {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		margin: 0;
		font-size: var(--text-secondary);
		font-weight: 550;
		font-variant-numeric: tabular-nums;
	}

	.track {
		flex: 1;
		min-width: 0;
		height: 3px;
	}

	.t {
		fill: var(--raised);
	}

	.f {
		fill: var(--text);
	}

	.would {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.would strong {
		color: var(--text);
		font-weight: 600;
	}

	.list {
		display: grid;
		border-top: 1px solid var(--rule);
	}

	.all {
		justify-self: start;
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		font-size: var(--text-secondary);
	}
</style>
