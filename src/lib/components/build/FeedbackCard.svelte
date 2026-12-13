<!--
  One review (build-spec › Feedback form › Author view): ratings, Would use it, the two texts of a
  full review, the builder's one public reply. The builder can Mark helpful (locked after 24 h),
  Reply once and Report; the reviewer can edit within 7 days.
-->
<script lang="ts">
	import { ThumbsUp } from '@lucide/svelte';
	import Avatar from '../Avatar.svelte';
	import Button from '../Button.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import TextField from '../TextField.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '../toast.svelte.ts';
	import type { FeedbackItem } from '#lib/server/content/feedback.ts';

	type Props = {
		item: FeedbackItem;
		isAuthor: boolean;
		signedIn: boolean;
		onedit?: () => void;
		onreport?: (id: string) => void;
	};
	let { item, isAuthor, signedIn, onedit, onreport }: Props = $props();
	// Local copies so Helpful and the reply update without a reload.
	let helpful = $derived(item.helpful);
	let shownReply = $derived(item.reply);

	const WOULD: Record<string, string> = { yes: 'Yes', maybe: 'Maybe', no: 'No' };
	const RATINGS = [
		['idea', 'Idea'],
		['design', 'Design'],
		['execution', 'Execution'],
		['usefulness', 'Usefulness']
	] as const;

	let busy = $state(false);
	let replying = $state(false);
	let reply = $state('');
	let replyError = $state<string | null>(null);

	async function toggleHelpful() {
		busy = true;
		const on = !helpful;
		const res = await api<{ helpful: boolean }>(`/feedback/${item.id}/helpful`, { body: { on } });
		busy = false;
		if (!res.ok) return void toast('error', res.message);
		helpful = res.data.helpful;
		toast(
			'success',
			on ? 'Marked helpful. You can undo this for 24 hours.' : 'Helpful mark removed'
		);
	}

	async function sendReply(e: SubmitEvent) {
		e.preventDefault();
		if (!reply.trim()) return void (replyError = 'Write a reply first.');
		busy = true;
		const res = await api(`/feedback/${item.id}/reply`, { body: { body: reply } });
		busy = false;
		if (!res.ok) return void (replyError = res.message);
		shownReply = reply.trim();
		replying = false;
	}
</script>

<article class="review" aria-labelledby="fb-{item.id}">
	<header>
		{#if item.reviewer}
			<Avatar name={item.reviewer.name} size={32} decorative />
			<p id="fb-{item.id}" class="who">
				{#if item.reviewer.handle}<a href="/@{item.reviewer.handle}">{item.reviewer.name}</a
					>{:else}{item.reviewer.name}{/if}
			</p>
		{:else}
			<p id="fb-{item.id}" class="who">[deleted]</p>
		{/if}
		<span class="muted"
			>{item.isFull ? 'Full review' : 'Quick feedback'} · <RelativeTime at={item.createdAt} /></span
		>
		{#if helpful}<span class="helpful">Helpful</span>{/if}
	</header>

	<dl class="ratings">
		{#each RATINGS as [k, label] (k)}
			<div>
				<dt>{label}</dt>
				<dd>{item.ratings[k]} / 5</dd>
			</div>
		{/each}
		<div>
			<dt>Would use it</dt>
			<dd>{WOULD[item.wouldUse]}</dd>
		</div>
	</dl>
	{#if item.earlierVersion}<p class="muted">Reviewed an earlier version.</p>{/if}

	{#if item.works}
		<h4>What works</h4>
		<p class="text">{item.works}</p>
	{/if}
	{#if item.change}
		<h4>What I'd change</h4>
		<p class="text">{item.change}</p>
	{/if}

	{#if shownReply}
		<div class="reply">
			<h4>Builder's reply</h4>
			<p class="text">{shownReply}</p>
		</div>
	{/if}

	<footer>
		{#if isAuthor}
			<Button
				size="sm"
				variant={helpful ? 'secondary' : 'ghost'}
				aria-pressed={helpful}
				disabled={busy || item.helpfulLocked}
				title={item.helpfulLocked ? 'Helpful can’t be undone after 24 hours.' : undefined}
				onclick={toggleHelpful}
			>
				{#snippet icon()}<ThumbsUp size={16} strokeWidth={1.5} />{/snippet}
				{helpful ? 'Helpful' : 'Mark helpful'}
			</Button>
			{#if !shownReply && !replying}
				<Button size="sm" variant="ghost" onclick={() => (replying = true)}>Reply</Button>
			{/if}
		{/if}
		{#if item.canEdit && onedit}
			<Button size="sm" variant="ghost" onclick={onedit}>Edit</Button>
		{/if}
		{#if signedIn && !item.mine && onreport}
			<Button size="sm" variant="ghost" onclick={() => onreport(item.id)}>Report</Button>
		{/if}
	</footer>

	{#if replying}
		<form class="reply-form" onsubmit={sendReply}>
			<TextField
				label="Your public reply (one per review)"
				kind="multiline"
				rows={3}
				maxlength={1000}
				bind:value={reply}
				error={replyError ?? undefined}
			/>
			<div class="row">
				<Button size="sm" variant="ghost" onclick={() => (replying = false)}>Cancel</Button>
				<Button size="sm" type="submit" loading={busy}>Post reply</Button>
			</div>
		</form>
	{/if}
</article>

<style>
	.review {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		min-width: 0;
	}

	header {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.who {
		margin: 0;
		font-weight: 600;
	}

	.who a {
		color: inherit;
	}

	.muted {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.helpful {
		padding: 0 var(--space-2);
		border-radius: var(--radius-full);
		background: var(--raised);
		color: var(--olive-text);
		font-size: var(--text-caption);
	}

	.ratings {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		margin: 0;
		font-size: var(--text-secondary);
	}

	.ratings div {
		display: flex;
		gap: var(--space-1);
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
	}

	h4 {
		margin: var(--space-2) 0 0;
		font-size: var(--text-secondary);
	}

	.text {
		margin: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.reply {
		padding-left: var(--space-3);
		border-left: 2px solid var(--rule);
	}

	footer,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.reply-form {
		display: grid;
		gap: var(--space-2);
	}
</style>
