<!--
  Post card. Variants: micro-post, devlog, news share, community post (community in the meta).
  States: normal, Mature blurred, held (author only), removed stub, deleted stub, pinned.
-->
<script lang="ts">
	import {
		MessageSquare,
		Bookmark,
		BookmarkCheck,
		Share2,
		Ellipsis,
		Pin,
		Clock,
		Link as LinkIcon,
		VolumeX,
		EyeOff,
		Flag,
		Pencil,
		Trash2,
		Shield,
		Repeat2
	} from '@lucide/svelte';
	import { canModerate } from '#lib/client/moderation.svelte.ts';
	import type { PostCardData } from '#lib/shared/view-types.ts';
	import type { MatureMode } from '#lib/shared/mature.ts';
	import Avatar from './Avatar.svelte';
	import Badge from './Badge.svelte';
	import FlairChip from './FlairChip.svelte';
	import CommunityFlairChip from './community/CommunityFlairChip.svelte';
	import VoteControl from './VoteControl.svelte';
	import RelativeTime from './RelativeTime.svelte';
	import Menu, { type MenuItem } from './Menu.svelte';
	import MatureOverlay from './MatureOverlay.svelte';
	import Image from './Image.svelte';
	import QuoteEmbed from './QuoteEmbed.svelte';

	type Props = {
		post: PostCardData;
		signedIn?: boolean;
		matureMode?: MatureMode;
		downvoteBlocked?: string | null;
		onvote?: (v: -1 | 0 | 1, reason?: string) => void;
		onaction?: (action: string) => void;
		headingLevel?: 2 | 3;
	};
	let {
		post,
		signedIn = true,
		matureMode = 'blurred',
		downvoteBlocked = null,
		onvote,
		onaction,
		headingLevel = 2
	}: Props = $props();

	const menu = $derived<MenuItem[]>([
		{ id: 'copy', label: 'Copy link', icon: LinkIcon },
		...(post.isOwn
			? [
					{ id: 'edit', label: 'Edit', icon: Pencil },
					{ id: 'pin', label: post.pinned ? 'Unpin from profile' : 'Pin to profile', icon: Pin },
					{ id: 'delete', label: 'Delete', icon: Trash2, danger: true, separatorBefore: true }
				]
			: [
					{ id: 'mute', label: 'Mute author', icon: VolumeX },
					{ id: 'hide', label: 'Hide this post', icon: EyeOff },
					{ id: 'report', label: 'Report', icon: Flag, danger: true, separatorBefore: true }
				]),
		...(signedIn && canModerate(post.community?.slug)
			? [{ id: 'moderate', label: 'Moderate', icon: Shield, separatorBefore: true }]
			: [])
	]);
	// Repost and Quote, for posts and builds (news reposts are made from the news page).
	const repostMenu = $derived<MenuItem[]>([
		{ id: 'repost', label: post.reposted ? 'Undo repost' : 'Repost', icon: Repeat2 },
		{ id: 'quote', label: 'Quote', icon: Pencil }
	]);
	const canRepost = $derived(signedIn && !post.isOwn && post.kind !== 'news_share');
	const blockedForNewcomer = $derived(
		post.newHere ? 'New here: their first 3 posts can’t be downvoted.' : null
	);
</script>

{#if post.status === 'deleted'}
	<article class="card stub" aria-label="Deleted post">
		<Trash2 size={16} strokeWidth={1.5} aria-hidden="true" /> Deleted by author
	</article>
{:else if post.status === 'removed'}
	<article class="card stub" aria-label="Removed post">
		<EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
		<span>
			Removed by mods{#if post.removedReason}: {post.removedReason}{/if}.
			<a href="/modlog">See the modlog</a>
		</span>
	</article>
{:else}
	<article class="card" class:held={post.status === 'held'} aria-labelledby="post-{post.id}-title">
		{#if post.repostedBy}<p class="pinned">
				<Repeat2 size={16} strokeWidth={1.5} aria-hidden="true" />
				<a href="/@{post.repostedBy.handle}">{post.repostedBy.name}</a>&nbsp;reposted
			</p>{/if}
		{#if post.pinned}<p class="pinned">
				<Pin size={16} strokeWidth={1.5} aria-hidden="true" /> Pinned
			</p>{/if}
		{#if post.status === 'held'}
			<p class="held-note" role="note">
				<Clock size={16} strokeWidth={1.5} aria-hidden="true" /> Held for review. Only you can see this.
				A human will check it within 24 h.
			</p>
		{/if}
		<div class="layout">
			<div class="vote-col">
				<!-- A news share is a repost with no content of its own, so it has no votes (L9). -->
				{#if post.kind !== 'news_share'}<VoteControl
						score={post.score}
						vote={post.myVote ?? 0}
						own={post.isOwn}
						{signedIn}
						downvoteBlocked={downvoteBlocked ?? blockedForNewcomer}
						upOnly={post.kind === 'build' ||
							post.flair === 'show_and_tell' ||
							post.flair === 'devlog'}
						needsReason={post.flair === 'ask'}
						{onvote}
					/>{/if}
			</div>
			<div class="main">
				<header class="meta">
					{#if post.kind === 'news_share' && post.news}
						<span class="source">{post.news.source}</span>
						<span>· shared by <a href="/@{post.author.handle}">{post.author.name}</a></span>
					{:else}
						<a class="author" href="/@{post.author.handle}">
							<Avatar name={post.author.name} src={post.author.avatarUrl} size={24} decorative />
							<span>{post.author.suspended ? '[suspended]' : post.author.name}</span>
						</a>
						{#each post.author.badges ?? [] as b (b)}<Badge kind={b} />{/each}
						{#if post.newHere}<Badge kind="new_here" />{/if}
						{#if post.aiAssisted}<Badge kind="ai_assisted" />{/if}
						{#if post.aiMark}<Badge kind={post.aiMark} />{/if}
					{/if}
					{#if post.community}
						<span>· <a href="/c/{post.community.slug}">{post.community.name}</a></span>
					{/if}
					<span>· <a class="when" href={post.url}><RelativeTime at={post.createdAt} /></a></span>
					{#if post.editedAt}<span title="Edited">· edited</span>{/if}
					<span class="flair"><FlairChip flair={post.flair} /></span>
					{#if post.communityFlair}<CommunityFlairChip flair={post.communityFlair} />{/if}
				</header>

				{#snippet body()}
					{#if post.title}
						<svelte:element this={`h${headingLevel}`} class="title" id="post-{post.id}-title">
							<a href={post.url}>{post.title}</a>
						</svelte:element>
					{:else}
						<svelte:element
							this={`h${headingLevel}`}
							class="visually-hidden"
							id="post-{post.id}-title"
						>
							<a href={post.url}>Post by {post.author.name}</a>
						</svelte:element>
					{/if}
					<p class="excerpt">{post.excerpt}</p>
					{#if post.news?.brief}
						<div class="brief">
							<span class="brief-label">AI summary</span>
							<p>{post.news.brief}</p>
						</div>
					{/if}
					{#if post.image}
						<Image {...post.image} variant="cover" zoomable={false} />
					{/if}
					{#if post.quote}<QuoteEmbed quote={post.quote} />{/if}
				{/snippet}

				{#if post.mature}
					<MatureOverlay mode={matureMode}>{@render body()}</MatureOverlay>
				{:else}
					{@render body()}
				{/if}

				<footer class="actions">
					<a class="act" href="{post.url}#comments">
						<MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />
						{post.commentCount}
						<span class="word">{post.commentCount === 1 ? 'comment' : 'comments'}</span>
					</a>
					{#if post.feedbackCount !== undefined && post.feedbackCount !== null}
						<a class="act" href="{post.url}#feedback">Feedback ({post.feedbackCount})</a>
					{/if}
					<span class="spacer"></span>
					{#if canRepost}
						<Menu label="Repost or quote" items={repostMenu} onselect={(id) => onaction?.(id)}>
							{#snippet trigger()}<Repeat2 size={18} strokeWidth={1.5} />{#if post.repostCount}<span
										class="count"
									>
										{post.repostCount}
									</span>{/if}{/snippet}
						</Menu>
					{/if}
					<button
						type="button"
						class="act icon"
						aria-label={post.bookmarked ? 'Remove bookmark' : 'Bookmark'}
						aria-pressed={post.bookmarked ?? false}
						onclick={() => onaction?.('bookmark')}
					>
						{#if post.bookmarked}<BookmarkCheck size={18} strokeWidth={1.5} />{:else}<Bookmark
								size={18}
								strokeWidth={1.5}
							/>{/if}
					</button>
					<button
						type="button"
						class="act icon"
						aria-label="Share"
						onclick={() => onaction?.('share')}
					>
						<Share2 size={18} strokeWidth={1.5} />
					</button>
					<Menu label="More actions" items={menu} onselect={(id) => onaction?.(id)}>
						{#snippet trigger()}<Ellipsis size={18} strokeWidth={1.5} />{/snippet}
					</Menu>
				</footer>
			</div>
		</div>
	</article>
{/if}

<style>
	/* A row in a list: hairline between rows, no fill. */
	.card {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}

	.card.held {
		padding-inline: var(--space-3);
		border-radius: var(--radius);
		background: var(--surface);
	}

	.stub {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.count {
		font-size: var(--text-secondary);
	}

	.pinned,
	.held-note {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.held-note {
		color: var(--accent-text);
	}

	.layout {
		display: flex;
		gap: var(--space-3);
	}

	.vote-col {
		flex: none;
		width: 40px;
		margin-left: calc(-1 * var(--space-2));
	}

	.main {
		display: grid;
		flex: 1;
		gap: var(--space-2);
		min-width: 0;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.meta a {
		color: inherit;
		text-decoration: none;
	}

	.meta a:hover {
		color: var(--text);
		text-decoration: underline;
	}

	.author {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--text) !important;
		font-weight: 550;
	}

	.source {
		color: var(--text);
	}

	.when {
		color: inherit;
		text-decoration: none;
	}

	.when:hover {
		text-decoration: underline;
	}

	.flair {
		margin-left: auto;
	}

	.title {
		margin: 0;
		font-size: var(--text-small-heading);
		font-weight: 600;
		line-height: var(--leading-heading);
		letter-spacing: var(--tracking-heading);
		overflow-wrap: anywhere;
	}

	.title a {
		color: var(--text);
		text-decoration: none;
	}

	.title a:hover {
		text-decoration: underline;
	}

	.excerpt {
		display: -webkit-box;
		margin: 0;
		overflow: hidden;
		color: var(--muted);
		font-size: var(--text-secondary);
		line-height: 1.55;
		overflow-wrap: anywhere;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
	}

	.brief {
		padding: var(--space-1) 0 var(--space-1) var(--space-3);
		border-left: 2px solid var(--rule-strong);
		font-size: var(--text-secondary);
	}

	.brief p {
		margin: var(--space-1) 0 0;
		color: var(--muted);
	}

	.brief-label {
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0;
		min-width: 0;
		margin: 0 0 calc(-1 * var(--space-2)) calc(-1 * var(--space-2));
	}

	.spacer {
		flex: 1;
	}

	.act {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font-size: var(--text-caption);
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
	}

	@media (width < 420px) {
		.word {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}

		.actions {
			gap: 0;
		}

		.vote-col {
			width: 36px;
			margin-left: calc(-1 * var(--space-3));
		}
	}

	.act.icon {
		justify-content: center;
		width: var(--tap);
		padding: 0;
	}

	.act:hover {
		background: var(--hover);
		color: var(--text);
	}

	.act[aria-pressed='true'] {
		color: var(--muted);
	}
</style>
