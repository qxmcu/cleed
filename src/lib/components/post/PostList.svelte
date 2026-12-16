<!--
  A list of post cards with the shared card actions (vote, bookmark, share, report, delete,
  moderate) and their dialogs. Used by community pages; the home feed has its own copy with the
  new-posts pill and filters.
-->
<script lang="ts">
	import PostCard from '../PostCard.svelte';
	import Dialog from '../Dialog.svelte';
	import ReportDialog from '../ReportDialog.svelte';
	import { cardAction, deletePost, sendReport, vote } from '#lib/client/post-actions.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { Flair } from '#lib/shared/catalog.ts';
	import type { PostCardData } from '#lib/shared/view-types.ts';

	type Props = {
		items: PostCardData[];
		canSeeMature: boolean;
		canDownvote: boolean;
		label: string;
	};
	let { items = $bindable(), canSeeMature, canDownvote, label }: Props = $props();

	const UPVOTE_ONLY = new Set<Flair>(['show_and_tell', 'devlog']);
	const reasons = REPORT_REASONS.map((r) => ({ value: r.id, label: r.label }));
	let reportOpen = $state(false);
	let reportTarget = $state<PostCardData | null>(null);
	let deleteOpen = $state(false);
	let deleteTarget = $state<PostCardData | null>(null);
	let deleting = $state(false);

	const hooks = {
		update: (p: PostCardData) => (items = items.map((x) => (x.id === p.id ? p : x))),
		remove: (id: string) => (items = items.filter((x) => x.id !== id)),
		removeAuthor: (authorId: string) =>
			(items = items.filter((x) => x.author.id !== authorId && x.repostedBy?.id !== authorId)),
		report: (p: PostCardData) => {
			reportTarget = p;
			reportOpen = true;
		},
		askDelete: (p: PostCardData) => {
			deleteTarget = p;
			deleteOpen = true;
		}
	};

	function downvoteBlocked(p: PostCardData): string | null {
		if (p.kind === 'build' || UPVOTE_ONLY.has(p.flair))
			return 'Builds, Show & Tell and Devlogs can only be upvoted.';
		if (!canDownvote) return 'Downvoting unlocks at 50 karma.';
		return null;
	}

	async function confirmDelete() {
		if (!deleteTarget) return;
		deleting = true;
		const ok = await deletePost(deleteTarget, hooks);
		deleting = false;
		if (ok) deleteOpen = false;
	}
</script>

<ul class="posts" aria-label={label}>
	{#each items as post (post.id)}
		<li>
			<PostCard
				{post}
				matureMode={canSeeMature ? 'blurred' : 'hidden'}
				downvoteBlocked={downvoteBlocked(post)}
				onvote={(v, reason) => vote(post, v, reason, hooks)}
				onaction={(a) => cardAction(a, post, hooks)}
			/>
		</li>
	{/each}
</ul>

{#if reportTarget}
	<ReportDialog
		bind:open={reportOpen}
		target="post"
		{reasons}
		onsubmit={({ reason, note }) => sendReport(`post:${reportTarget!.id}`, reason, note)}
	/>
{/if}

<Dialog
	bind:open={deleteOpen}
	title="Delete post?"
	variant="danger"
	confirmLabel="Delete post"
	submitting={deleting}
	onconfirm={confirmDelete}
>
	<p>Comments stay readable under a “Deleted by author” stub.</p>
</Dialog>

<style>
	.posts {
		display: grid;
		gap: 0;
		border-top: 1px solid var(--rule);
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
