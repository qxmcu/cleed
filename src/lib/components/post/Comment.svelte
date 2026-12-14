<!--
  One comment and its replies (build-spec › Post page, item 7): author, OP badge, time, body,
  vote, Reply, overflow (Copy link, Report, Edit/Delete own). Nested 3 levels, then
  "Continue thread →". Tapping the thread line collapses the comment and its replies.
-->
<script lang="ts">
	import CommunityFlairChip from '../community/CommunityFlairChip.svelte';
	import TapGif from '#lib/components/TapGif.svelte';
	import { Ellipsis } from '@lucide/svelte';
	import Comment from './Comment.svelte';
	import CommentBox from './CommentBox.svelte';
	import Badge from '../Badge.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import VoteControl from '../VoteControl.svelte';
	import Menu, { type MenuItem } from '../Menu.svelte';
	import Markdown from '../Markdown.svelte';
	import type { CommentView } from '#lib/server/content/comments.ts';
	import { canModerate } from '#lib/client/moderation.svelte.ts';

	type Props = {
		comment: CommentView;
		postId: string;
		postUrl: string;
		signedIn: boolean;
		canReply: boolean;
		canDownvote: boolean;
		topAnswerId: string | null;
		viewerIsOp: boolean;
		/** Discussions let their author mark one top-level comment as the top answer. */
		isDiscussion?: boolean;
		onvote: (c: CommentView, v: -1 | 0 | 1) => void;
		onaction: (c: CommentView, action: string) => void;
		onposted: () => void;
		editing: string | null;
		/** The post's community slug, so its mods get Moderate in the menu. */
		community?: string | null;
	};
	let props: Props = $props();
	const c = $derived(props.comment);
	let collapsed = $state(false);
	let replying = $state(false);

	const gone = $derived(c.status === 'deleted' || c.status === 'removed');
	const canPickTop = $derived(
		!!props.isDiscussion && props.viewerIsOp && c.depth === 0 && c.status === 'live'
	);
	const menu = $derived<MenuItem[]>([
		{ id: 'copy', label: 'Copy link' },
		...(canPickTop
			? [
					props.topAnswerId === c.id
						? { id: 'top-answer-clear', label: 'Remove top answer' }
						: { id: 'top-answer', label: 'Mark as top answer' }
				]
			: []),
		...(c.isOwn
			? [
					{ id: 'edit', label: 'Edit' },
					{ id: 'delete', label: 'Delete', danger: true, separatorBefore: true }
				]
			: props.signedIn
				? [
						...(props.viewerIsOp && c.author
							? [{ id: 'hide-user', label: 'Hide this user’s comments on my posts' }]
							: []),
						{ id: 'report', label: 'Report', danger: true, separatorBefore: true }
					]
				: []),
		...(props.signedIn && canModerate(props.community)
			? [{ id: 'moderate', label: 'Moderate', separatorBefore: true }]
			: [])
	]);
</script>

<li class="comment" id="c-{c.id}" class:top={props.topAnswerId === c.id}>
	<button
		type="button"
		class="line"
		aria-expanded={!collapsed}
		aria-label={collapsed ? 'Expand thread' : 'Collapse thread'}
		onclick={() => (collapsed = !collapsed)}
	></button>
	<div class="main">
		<header class="meta">
			{#if c.author && !c.author.suspended}
				<a class="name" href="/@{c.author.handle}">{c.author.name}</a>
			{:else}
				<span class="name">{c.author?.name ?? '[deleted]'}</span>
			{/if}
			{#if c.author?.isOp}<Badge kind="op" />{/if}
			{#if c.author?.flair}<CommunityFlairChip flair={c.author.flair} small />{/if}
			{#if props.topAnswerId === c.id}<span class="top-tag">Top answer</span>{/if}
			<span class="muted"><RelativeTime at={c.createdAt} /></span>
			{#if c.editedAt}<span class="muted">· edited</span>{/if}
		</header>

		{#if !collapsed}
			{#if c.status === 'deleted'}
				<p class="muted">[deleted]</p>
			{:else if c.status === 'removed'}
				<p class="muted">Removed by mods. <a href="/modlog">See the modlog</a></p>
			{:else if props.editing === c.id}
				<CommentBox
					postId={props.postId}
					editId={c.id}
					initial={c.source ?? ''}
					label="Edit comment"
					onposted={props.onposted}
					oncancel={() => props.onaction(c, 'cancel-edit')}
				/>
			{:else}
				{#if c.status === 'held'}<p class="held">Held for review</p>{/if}
				<Markdown html={c.html} />
				{#if c.media?.kind === 'gif'}
					<TapGif
						class="comment-media"
						src={c.media.url}
						alt={c.media.alt}
						width={c.media.width}
						height={c.media.height}
					/>
				{:else if c.media}
					<img
						class="comment-media"
						src={c.media.url}
						alt={c.media.alt}
						width={c.media.width}
						height={c.media.height}
						loading="lazy"
					/>
				{/if}
			{/if}

			{#if c.labels?.length}
				<aside aria-label="Private moderation labels">
					{#each c.labels as label (label.id)}
						<p>
							{label.labels.join(', ').replaceAll('_', ' ')}{label.reason
								? ' · ' + label.reason
								: ''}
						</p>
						{#if c.isOwn}<a href={'/appeal/' + label.id}>Appeal label</a>{/if}
					{/each}
				</aside>
			{/if}
			{#if !gone && props.editing !== c.id}
				<footer class="actions">
					<VoteControl
						score={c.score}
						vote={c.myVote}
						own={c.isOwn}
						signedIn={props.signedIn}
						signInHref="/signin?next={encodeURIComponent(props.postUrl)}"
						downvoteBlocked={props.canDownvote ? null : 'Downvoting unlocks at 50 karma.'}
						orientation="horizontal"
						onvote={(v) => props.onvote(c, v)}
					/>
					{#if props.canReply && c.depth < 2}
						<button type="button" class="act" onclick={() => (replying = !replying)}>Reply</button>
					{/if}
					{#if menu.length}
						<Menu label="Comment actions" items={menu} onselect={(id) => props.onaction(c, id)}>
							{#snippet trigger()}<Ellipsis size={20} strokeWidth={1.5} />{/snippet}
						</Menu>
					{/if}
				</footer>
			{/if}

			{#if replying}
				<CommentBox
					postId={props.postId}
					parentId={c.id}
					label="Reply to {c.author?.name ?? 'comment'}"
					onposted={() => {
						replying = false;
						props.onposted();
					}}
					oncancel={() => (replying = false)}
				/>
			{/if}

			{#if c.replies.length}
				<ol class="replies">
					{#each c.replies as r (r.id)}
						<Comment {...props} comment={r} />
					{/each}
				</ol>
			{/if}
			{#if c.hasMore}
				<a class="continue" href="{props.postUrl}?thread={c.id}#comments">Continue thread →</a>
			{/if}
		{/if}
	</div>
</li>

<style>
	:global(.comment-media) {
		display: block;
		max-width: min(100%, 320px);
		height: auto;
		margin-top: var(--space-2);
		border-radius: var(--radius-card);
		background: var(--fill);
	}

	.comment {
		display: grid;
		grid-template-columns: 20px 1fr;
		gap: var(--space-2);
		list-style: none;
	}

	.comment.top > .main {
		padding: var(--space-2);
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	.line {
		position: relative;
		width: 20px;
		min-height: var(--tap);
		border: 0;
		border-radius: var(--radius-full);
		padding: 0;
		background: transparent;
		cursor: pointer;
	}

	.line::before {
		content: '';
		position: absolute;
		inset: 0 9px;
		background: var(--rule);
	}

	.line:hover {
		background: var(--hover);
	}

	.line:active {
		background: var(--pressed);
	}

	.line:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.main {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-secondary);
	}

	.name {
		font-weight: 600;
		color: inherit;
	}

	.muted {
		color: var(--muted);
		margin: 0;
	}

	.held,
	.top-tag {
		margin: 0;
		color: var(--ochre-text);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.top-tag {
		color: var(--olive-text);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}

	.act {
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-caption);
		cursor: pointer;
	}

	.act:hover {
		background: var(--hover);
		color: var(--paper);
	}

	.act:focus-visible,
	.continue:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.replies {
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	.continue {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		color: var(--terracotta-text);
		font-size: var(--text-secondary);
	}
</style>
