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
	import Avatar from '../Avatar.svelte';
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
	const countReplies = (x: CommentView): number =>
		x.replies.reduce((n, r) => n + 1 + countReplies(r), 0);
	const hidden = $derived(countReplies(c));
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

<li
	class="comment"
	id="c-{c.id}"
	class:top={props.topAnswerId === c.id}
	class:nested={c.depth > 0}
	class:collapsed
	class:has-replies={c.replies.length > 0 || c.hasMore}
>
	<div class="rail">
		<Avatar name={c.author?.name ?? '?'} size={24} decorative />
		<button
			type="button"
			class="line"
			aria-expanded={!collapsed}
			aria-label={collapsed ? 'Expand thread' : 'Collapse thread'}
			onclick={() => (collapsed = !collapsed)}
		></button>
	</div>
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

		{#if collapsed}
			{#if hidden}
				<button type="button" class="expand" onclick={() => (collapsed = false)}>
					+ {hidden}
					{hidden === 1 ? 'reply' : 'replies'}
				</button>
			{/if}
		{:else}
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
							{#snippet trigger()}<Ellipsis size={18} strokeWidth={1.5} />{/snippet}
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
		background: var(--surface);
	}

	.comment {
		display: grid;
		grid-template-columns: 24px minmax(0, 1fr);
		gap: var(--space-3);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
		list-style: none;
	}

	.comment.nested {
		padding: var(--space-3) 0 0;
		border-bottom: 0;
	}

	.rail {
		display: grid;
		grid-template-rows: 24px minmax(0, 1fr);
		justify-items: center;
		gap: var(--space-1);
	}

	.line {
		position: relative;
		width: 24px;
		min-height: 24px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		cursor: pointer;
	}

	.line::before {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 11.5px;
		width: 1px;
		background: var(--rule-strong);
		content: '';
	}

	.line:hover::before {
		background: var(--muted);
	}

	.line:hover {
		background: var(--hover);
	}

	.comment:not(.has-replies) > .rail > .line::before,
	.collapsed > .rail > .line::before {
		display: none;
	}

	.main {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.comment.top > .main {
		padding: var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		min-height: 24px;
		font-size: var(--text-secondary);
	}

	.name {
		color: inherit;
		font-weight: 550;
		text-decoration: none;
	}

	a.name:hover {
		text-decoration: underline;
	}

	.meta .muted {
		font-size: var(--text-caption);
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.held,
	.top-tag {
		margin: 0;
		color: var(--accent-text);
		font-size: var(--text-caption);
		font-weight: 550;
	}

	.top-tag {
		color: var(--text);
	}

	.main :global(.md) {
		font-size: var(--text-secondary);
	}

	.actions {
		display: flex;
		align-items: center;
		gap: 0;
		margin: calc(-1 * var(--space-2)) 0 calc(-1 * var(--space-2)) calc(-1 * var(--space-3));
	}

	.actions :global(.vote .btn) {
		width: 36px;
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
		color: var(--text);
	}

	.expand {
		justify-self: start;
		min-height: 32px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-caption);
		cursor: pointer;
	}

	.expand:hover {
		color: var(--text);
	}

	.act:focus-visible,
	.continue:focus-visible,
	.expand:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.replies {
		display: grid;
		margin: 0;
		padding: 0;
	}

	.continue {
		display: inline-flex;
		align-items: center;
		justify-self: start;
		min-height: var(--tap);
		color: var(--muted);
		font-size: var(--text-secondary);
		text-decoration: none;
	}

	.continue:hover {
		color: var(--text);
		text-decoration: underline;
	}

	/* Phones: nested replies tighten so three levels still leave room for text. */
	@media (width < 480px) {
		.comment.nested {
			grid-template-columns: 20px minmax(0, 1fr);
			gap: var(--space-2);
		}

		.comment.nested > .rail {
			grid-template-rows: 20px minmax(0, 1fr);
		}

		.comment.nested > .rail :global(.avatar) {
			width: 20px;
			height: 20px;
			font-size: 9px;
		}

		.comment.nested .line {
			width: 20px;
		}

		.comment.nested .line::before {
			left: 9.5px;
		}
	}
</style>
