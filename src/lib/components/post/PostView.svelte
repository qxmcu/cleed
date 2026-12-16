<!--
  Post page (build-spec › Post page) for /p/:id/:slug and /b/:id/:slug: breadcrumb, author row,
  title and body, build or link card, labels, action bar, comments. States: deleted, removed
  (modlog reason), held (author only), locked, Mature, author suspended. Discussion posts get
  the "Discussion" label, the "Join the discussion" box at the top and lock / top answer controls.
-->
<script lang="ts">
	import { goto, invalidateAll, replaceState } from '$app/navigation';
	import {
		Bookmark,
		BookmarkCheck,
		Ellipsis,
		ExternalLink,
		Lock,
		MessageSquare,
		Share2,
		Trash2,
		EyeOff
	} from '@lucide/svelte';
	import Avatar from '../Avatar.svelte';
	import Badge from '../Badge.svelte';
	import Button from '../Button.svelte';
	import Dialog from '../Dialog.svelte';
	import FlairChip from '../FlairChip.svelte';
	import CommunityFlairChip from '../community/CommunityFlairChip.svelte';
	import Markdown from '../Markdown.svelte';
	import Image from '../Image.svelte';
	import MatureOverlay from '../MatureOverlay.svelte';
	import Menu, { type MenuItem } from '../Menu.svelte';
	import { AI_MARK_ACTION, AI_MARK_THRESHOLD } from '#lib/shared/ai-marks.ts';
	import PushPrompt from '../PushPrompt.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import ReportDialog from '../ReportDialog.svelte';
	import ShareSheet from '../ShareSheet.svelte';
	import Tabs from '../Tabs.svelte';
	import VoteControl from '../VoteControl.svelte';
	import LoadMore from '../LoadMore.svelte';
	import Comment from './Comment.svelte';
	import CommentBox from './CommentBox.svelte';
	import { toast } from '../toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { sendReport } from '#lib/client/post-actions.ts';
	import { canModerate, openModeration } from '#lib/client/moderation.svelte.ts';
	import { FLAIRS } from '#lib/shared/catalog.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { loadPostRoute } from '#lib/server/post-route.ts';
	import type { CommentView } from '#lib/server/content/comments.ts';
	import type { loadBuildExtras } from '#lib/server/build-route.ts';
	import FeedbackPanel from '../build/FeedbackPanel.svelte';
	import OwnerBar from '../build/OwnerBar.svelte';
	import CollabInvite from '../build/CollabInvite.svelte';

	type Data = Awaited<ReturnType<typeof loadPostRoute>>;
	type Extras = Awaited<ReturnType<typeof loadBuildExtras>> | null;
	let { data, extras = null }: { data: Data; extras?: Extras } = $props();
	const LINK_LABELS: Record<string, string> = {
		live: 'Live',
		repo: 'Repo',
		store: 'Store',
		other: 'Link'
	};
	const STATUS_LABELS: Record<string, string> = { idea: 'Idea', wip: 'WIP', launched: 'Launched' };

	const post = $derived(data.post);
	const isDiscussion = $derived(post.type === 'discussion');
	const gone = $derived(post.status === 'deleted' || post.status === 'removed');
	const pageTitle = $derived(
		post.build?.name ?? post.title ?? (gone ? 'Post' : `Post by ${post.author?.name ?? 'a member'}`)
	);
	const upOnly = $derived(
		post.type === 'build' || post.flair === 'show_and_tell' || post.flair === 'devlog'
	);
	const FEEDBACK_MODES: Record<string, string> = {
		roast_my_build: 'Roast My Build',
		feedback_welcome: 'Feedback Welcome',
		just_sharing: 'Just Sharing'
	};
	const reasons = REPORT_REASONS.map((r) => ({ value: r.id, label: r.label }));

	// Local copies so votes, bookmarks and follows update without a reload.
	let score = $state(0);
	let myVote = $state<-1 | 0 | 1>(0);
	let bookmarked = $state(false);
	let aiMarked = $state(false);
	let aiLabel = $state<'ai_slop' | 'ai_needs_work' | null>(null);
	let aiPending = $state(false);
	let reviewing = $state(false);
	let following = $state(false);
	let comments = $state<CommentView[]>([]);
	let commentCursor = $state<string | null>(null);
	$effect.pre(() => {
		score = data.post.score;
		myVote = data.post.myVote;
		bookmarked = data.post.bookmarked;
		aiMarked = data.post.myAiMark;
		aiLabel = data.post.aiMark;
		aiPending = data.post.aiMarkPending;
		following = data.post.author?.following ?? false;
		comments = data.comments.items;
		commentCursor = data.comments.nextCursor;
	});

	async function reviewAiMark(decision: 'confirm' | 'dismiss') {
		reviewing = true;
		const res = await api<{ state: string }>(`/posts/${data.post.id}/ai-mark/review`, {
			method: 'POST',
			body: { decision }
		});
		reviewing = false;
		if (!res.ok) return toast('error', res.message);
		aiPending = false;
		if (decision === 'dismiss') aiLabel = null;
		toast('success', decision === 'confirm' ? 'Label confirmed' : 'Label dismissed');
	}

	let shareOpen = $state(false);
	let reportOpen = $state(false);
	let reportTarget = $state<{ kind: 'post' | 'comment' | 'feedback'; id: string } | null>(null);
	let deleteOpen = $state(false);
	let deleteComment = $state<CommentView | null>(null);
	let deleting = $state(false);
	let editing = $state<string | null>(null);
	let pushOpen = $state(false);
	let loadingMore = $state(false);
	let moreError = $state<string | null>(null);
	$effect(() => {
		if (data.offerPush) pushOpen = true;
	});
	// After a new build is published: offer Discover builds, once the push prompt (if any) is done.
	let listingOpen = $state(false);
	let listingAsked = false;
	$effect(() => {
		if (data.offerListing && !pushOpen && !listingAsked) {
			listingAsked = true;
			listingOpen = true;
			// Asked once: the link stays clean for copying and sharing.
			const rest = location.search
				.slice(1)
				.split('&')
				.filter((p) => p && p !== 'published=1');
			replaceState(
				location.pathname + (rest.length ? `?${rest.join('&')}` : '') + location.hash,
				{}
			);
		}
	});

	let featuredOverride = $state<boolean | null>(null);
	const featuredOn = $derived(featuredOverride ?? data.landingFeature?.on ?? false);
	const menu = $derived<MenuItem[]>([
		{ id: 'copy', label: 'Copy link' },
		...(post.isOwn
			? [
					{ id: 'edit', label: 'Edit' },
					...(isDiscussion
						? [{ id: 'lock', label: post.isLocked ? 'Reopen discussion' : 'Lock discussion' }]
						: []),
					{ id: 'delete', label: 'Delete', danger: true, separatorBefore: true }
				]
			: data.signedIn
				? [
						...(post.canAiMark
							? [
									{
										id: 'ai-mark',
										label: aiMarked
											? AI_MARK_ACTION[post.aiMarkKind].off
											: AI_MARK_ACTION[post.aiMarkKind].on
									}
								]
							: []),
						{ id: 'mute', label: 'Mute author' },
						{ id: 'block', label: 'Block user' },
						{ id: 'report', label: 'Report', danger: true, separatorBefore: true }
					]
				: []),
		...(data.signedIn && canModerate(post.community?.slug)
			? [{ id: 'moderate', label: 'Moderate', separatorBefore: true }]
			: []),
		...(data.landingFeature
			? [
					{
						id: 'feature',
						label: featuredOn ? 'Remove from the landing page' : 'Feature on the landing page'
					}
				]
			: [])
	]);

	async function acceptFlair(label: string) {
		const result = await api('/moderation/flair/' + label, { body: {} });
		if (result.ok) await invalidateAll();
		else toast('error', result.message);
	}

	async function onVote(v: -1 | 0 | 1, reason?: string) {
		const before = { score, myVote };
		myVote = v;
		const res = await api<{ score: number; myVote: -1 | 0 | 1 }>(`/posts/${post.id}/vote`, {
			body: { value: v, reason }
		});
		if (res.ok) ({ score, myVote } = res.data);
		else {
			({ score, myVote } = before);
			toast('error', res.message);
		}
	}

	async function toggleBookmark() {
		const on = !bookmarked;
		bookmarked = on;
		const res = await api(`/posts/${post.id}/bookmark`, { body: { on } });
		if (!res.ok) {
			bookmarked = !on;
			toast('error', res.message);
		} else toast('success', on ? 'Saved to bookmarks' : 'Removed from bookmarks');
	}

	async function toggleFollow() {
		if (!post.author) return;
		const on = !following;
		following = on;
		const res = await api('/follow', {
			method: on ? 'POST' : 'DELETE',
			body: { type: 'user', id: post.author.id }
		});
		if (!res.ok) {
			following = !on;
			toast('error', res.message);
		}
	}

	const link = () => new URL(post.url, location.origin).toString();

	async function postAction(id: string) {
		switch (id) {
			case 'copy':
				await navigator.clipboard?.writeText(link()).catch(() => undefined);
				toast('success', 'Link copied');
				return;
			case 'edit':
				await goto(`/edit/${post.id}`);
				return;
			case 'feature': {
				const on = !featuredOn;
				const res = await api(`/admin/posts/${post.id}/featured`, {
					method: 'PUT',
					body: { on }
				});
				if (!res.ok) return void toast('error', res.message);
				featuredOverride = on;
				toast('success', on ? 'Featured on the landing page' : 'Removed from the landing page');
				return;
			}
			case 'delete':
				deleteComment = null;
				deleteOpen = true;
				return;
			case 'lock': {
				const res = await api(`/posts/${post.id}`, {
					method: 'PATCH',
					body: { locked: !post.isLocked }
				});
				if (res.ok) await invalidateAll();
				else toast('error', res.message);
				return;
			}
			case 'block': {
				if (!post.author) break;
				const result = await api('/block/' + post.author.id, { body: {} });
				if (result.ok) await goto('/');
				else toast('error', result.message);
				break;
			}
			case 'mute': {
				if (!post.author) return;
				const res = await api(`/mute/${post.author.id}`, { body: {} });
				if (res.ok) toast('success', `Muted @${post.author.handle}`);
				else toast('error', res.message);
				return;
			}
			case 'ai-mark': {
				const on = !aiMarked;
				aiMarked = on;
				const res = await api<{ label: 'ai_slop' | 'ai_needs_work' | null }>(
					`/posts/${post.id}/ai-mark`,
					{ method: 'PUT', body: { on } }
				);
				if (!res.ok) {
					aiMarked = !on;
					toast('error', res.message);
					return;
				}
				aiLabel = res.data.label;
				toast(
					'success',
					on
						? `Marked. The label shows once ${AI_MARK_THRESHOLD} members agree and a moderator confirms it.`
						: 'Mark removed'
				);
				return;
			}
			case 'report':
				reportTarget = { kind: 'post', id: post.id };
				reportOpen = true;
				return;
			case 'moderate':
				openModeration('post:' + post.id);
				return;
		}
	}

	async function commentVote(c: CommentView, v: -1 | 0 | 1) {
		const res = await api<{ score: number; myVote: -1 | 0 | 1 }>(`/comments/${c.id}/vote`, {
			body: { value: v }
		});
		if (res.ok) {
			c.score = res.data.score;
			c.myVote = res.data.myVote;
		} else toast('error', res.message);
	}

	async function commentAction(c: CommentView, id: string) {
		switch (id) {
			case 'copy':
				await navigator.clipboard
					?.writeText(`${link()}?thread=${c.id}#c-${c.id}`)
					.catch(() => undefined);
				toast('success', 'Link copied');
				return;
			case 'edit':
				editing = c.id;
				return;
			case 'cancel-edit':
				editing = null;
				return;
			case 'delete':
				deleteComment = c;
				deleteOpen = true;
				return;
			case 'report':
				reportTarget = { kind: 'comment', id: c.id };
				reportOpen = true;
				return;
			case 'moderate':
				openModeration('comment:' + c.id);
				return;
			case 'hide-user': {
				if (!c.author) return;
				const res = await api(`/mute/${c.author.id}?kind=hide_comments`, { body: {} });
				if (res.ok) toast('success', `Comments from ${c.author.name} are hidden on your posts`);
				else toast('error', res.message);
				return;
			}
			case 'top-answer':
			case 'top-answer-clear': {
				const top = id === 'top-answer' ? c.id : null;
				const res = await api(`/posts/${post.id}`, { method: 'PATCH', body: { topAnswer: top } });
				if (res.ok) {
					toast('success', top ? 'Marked as top answer' : 'Top answer removed');
					await invalidateAll();
				} else toast('error', res.message);
				return;
			}
		}
	}

	async function confirmDelete() {
		deleting = true;
		const res = deleteComment
			? await api(`/comments/${deleteComment.id}`, { method: 'DELETE' })
			: await api(`/posts/${post.id}`, { method: 'DELETE' });
		deleting = false;
		if (!res.ok) {
			toast('error', res.message);
			return;
		}
		deleteOpen = false;
		toast('success', deleteComment ? 'Comment deleted' : 'Post deleted');
		await invalidateAll();
	}

	async function refreshComments() {
		editing = null;
		await invalidateAll();
	}

	async function moreComments() {
		if (!commentCursor) return;
		loadingMore = true;
		moreError = null;
		const res = await api<{ items: CommentView[]; nextCursor: string | null }>(
			`/posts/${post.id}/comments?sort=${data.sort}&cursor=${encodeURIComponent(commentCursor)}`
		);
		loadingMore = false;
		if (!res.ok) {
			moreError = res.message;
			return;
		}
		comments = [...comments, ...res.data.items];
		commentCursor = res.data.nextCursor;
	}

	const flairLabel = $derived(FLAIRS.find((f) => f.id === post.flair)?.label ?? '');
	const signInHref = $derived(`/signin?next=${encodeURIComponent(post.url)}`);
</script>

<svelte:head>
	<title>{pageTitle} · cleed.</title>
	{#if post.isMature || post.status !== 'live'}<meta name="robots" content="noindex" />{/if}
	{#if !gone}
		<meta property="og:title" content={pageTitle} />
		<meta name="twitter:title" content={pageTitle} />
		<meta property="og:type" content="article" />
		{#if post.summary}
			<meta name="description" content={post.summary} />
			<meta property="og:description" content={post.summary} />
		{/if}
	{/if}
</svelte:head>

<article class="post" aria-labelledby="post-title">
	<nav class="crumbs" aria-label="Breadcrumb">
		{#if post.community}<a href="/c/{post.community.slug}">{post.community.name}</a> ›{/if}
		<span>{flairLabel}</span>
	</nav>

	{#if data.labels?.length}
		<aside aria-label="Private moderation labels">
			{#each data.labels as label (label.id)}
				<p>
					{label.labels.join(', ').replaceAll('_', ' ')}{label.reason ? ' · ' + label.reason : ''}
				</p>
				{#if post.isOwn}
					<a href={'/appeal/' + label.id}>Appeal label</a>
					{#if post.status === 'live' && label.suggested_flair}
						<Button size="sm" onclick={() => acceptFlair(label.id)}>
							Use {FLAIRS.find(({ id }) => id === label.suggested_flair)?.label ??
								'suggested flair'}
						</Button>
					{/if}
				{/if}
			{/each}
		</aside>
	{/if}

	{#if post.status === 'deleted'}
		<p class="stub">
			<Trash2 size={16} strokeWidth={1.5} aria-hidden="true" /> Deleted by author
		</p>
	{:else if post.status === 'removed'}
		<p class="stub">
			<EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
			<span>
				Removed by mods{#if post.removedReason}: {post.removedReason}{/if}.
				<a href="/modlog">See the modlog</a>
			</span>
		</p>
	{:else}
		{#if post.status === 'held'}
			<p class="notice">Held for review. Only you can see this post until a human checks it.</p>
		{/if}

		<header class="author">
			{#if post.author}
				<Avatar name={post.author.name} src={post.author.avatarUrl} size={32} decorative />
				<div class="who">
					<p class="name">
						{#if post.author.suspended}
							{post.author.name}
						{:else}
							<a href="/@{post.author.handle}">{post.author.name}</a>
						{/if}
						{#if post.author.isBuilder}<Badge kind="builder" />{/if}
						{#if post.newHere}<Badge kind="new_here" />{/if}
						{#if post.community?.authorFlair}<CommunityFlairChip
								flair={post.community.authorFlair}
								small
							/>{/if}
					</p>
					<p class="muted">
						{#if !post.author.suspended}@{post.author.handle} ·{/if}
						<RelativeTime at={post.createdAt} />
						{#if post.editedAt}· edited <RelativeTime at={post.editedAt} />{/if}
					</p>
				</div>
				{#if data.signedIn && !post.isOwn && !post.author.suspended}
					<Button size="sm" variant={following ? 'ghost' : 'secondary'} onclick={toggleFollow}>
						{following ? 'Following' : 'Follow'}
					</Button>
				{/if}
			{/if}
		</header>

		{#if post.title}<h1 id="post-title">{post.title}</h1>{:else}<h1
				id="post-title"
				class="visually-hidden"
			>
				Post by {post.author?.name}
			</h1>{/if}

		{#if post.build}<p class="one">{post.build.oneLiner}</p>{/if}

		{#snippet content()}
			{#if post.build}
				<section class="build" aria-label="Build">
					{#if extras?.coverUrl}
						<div class="cover">
							<img
								src={extras.coverUrl}
								alt="Cover for {post.build.name}"
								width="1200"
								height="630"
							/>
						</div>
					{/if}
					<dl class="facts">
						<div>
							<dt>Status</dt>
							<dd>
								<span class="status {post.build.status}">
									{STATUS_LABELS[post.build.status] ?? post.build.status}
								</span>
								{#if extras}<span class="muted">
										Build score {extras.summary.buildScore.toFixed(1)}
									</span>{/if}
							</dd>
						</div>
						{#if post.build.hub}
							<div>
								<dt>Hub</dt>
								<dd><a href="/hub/{post.build.hub.slug}">{post.build.hub.name}</a></dd>
							</div>
						{/if}
						{#if Object.values(post.build.links).some(Boolean)}
							<div>
								<dt>Links</dt>
								<dd>
									<ul class="links">
										{#each Object.entries(post.build.links).filter(([, h]) => h) as [kind, href] (kind)}
											<li>
												<a {href} rel="noopener nofollow ugc" target="_blank">
													{LINK_LABELS[kind] ?? kind}
													<ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />
												</a>
											</li>
										{/each}
									</ul>
								</dd>
							</div>
						{/if}
						{#if post.build.stack.length}
							<div>
								<dt>Stack</dt>
								<dd>
									<ul class="stack" aria-label="Stack">
										{#each post.build.stack as tag (tag)}
											<li><a href="/stack/{encodeURIComponent(tag)}">{tag}</a></li>
										{/each}
									</ul>
								</dd>
							</div>
						{/if}
						{#if post.build.collaborators.length}
							<div>
								<dt>With</dt>
								<dd>
									{#each post.build.collaborators as c, i (c.id)}{i ? ', ' : ''}<a
											href="/@{c.handle}"
										>
											{c.name}
										</a>{/each}
								</dd>
							</div>
						{/if}
					</dl>
				</section>
			{/if}
			<Markdown html={post.html} />
			{#if post.images.length}
				<div class="gallery" class:single={post.images.length === 1}>
					{#each post.images as img (img.key)}
						<Image
							src={img.url}
							alt={img.alt}
							width={img.width}
							height={img.height}
							variant={post.images.length === 1 ? 'inline' : 'gallery'}
							aiGenerated={img.ai}
						/>
					{/each}
				</div>
			{/if}
			{#if post.news}
				<a class="link-card" href={post.news.url}>
					<span class="muted">News · {post.news.source}</span>
					<strong>{post.news.title}</strong>
				</a>
			{/if}
			{#if post.link}
				<a
					class="link-card"
					href={post.link.url}
					rel="noopener noreferrer nofollow ugc"
					target="_blank"
				>
					<span class="muted">{post.link.site ?? new URL(post.link.url).hostname}</span>
					{#if post.link.title}<strong>{post.link.title}</strong>{/if}
					{#if post.link.description}<span>{post.link.description}</span>{/if}
				</a>
			{/if}
		{/snippet}

		{#if post.isMature}
			<MatureOverlay mode={data.matureMode === 'hidden' ? 'hidden' : 'blurred'}>
				{@render content()}
			</MatureOverlay>
		{:else}
			{@render content()}
		{/if}

		<div class="labels">
			<FlairChip flair={post.flair} />
			{#if post.community?.flair}<CommunityFlairChip flair={post.community.flair} />{/if}
			{#if post.isMature}<Badge kind="mature" />{/if}
			{#if post.aiAssisted}<Badge kind="ai_assisted" />{/if}
			{#if aiLabel}<Badge kind={aiLabel} />{/if}
			{#if post.feedbackMode && FEEDBACK_MODES[post.feedbackMode]}
				<span class="mode">{FEEDBACK_MODES[post.feedbackMode]}</span>
			{/if}
		</div>
		{#if aiLabel && (aiPending || post.canReviewAiMark)}
			<aside class="ai-review" aria-label="AI label review">
				{#if aiPending}
					<p class="muted">
						Only {post.isOwn ? 'you' : 'the author'} and moderators see this label until a moderator confirms
						it.
					</p>
				{/if}
				{#if post.canReviewAiMark}
					<div class="ai-review-actions">
						{#if aiPending}
							<Button size="sm" loading={reviewing} onclick={() => reviewAiMark('confirm')}>
								Confirm label
							</Button>
						{/if}
						<Button
							size="sm"
							variant="ghost"
							loading={reviewing}
							onclick={() => reviewAiMark('dismiss')}
						>
							{aiPending ? 'Dismiss' : 'Remove label'}
						</Button>
					</div>
				{/if}
			</aside>
		{/if}

		<footer class="actions">
			<VoteControl
				{score}
				vote={myVote}
				own={post.isOwn}
				signedIn={data.signedIn}
				{signInHref}
				{upOnly}
				needsReason={post.flair === 'ask'}
				downvoteBlocked={post.newHere
					? 'New here: their first 3 posts can’t be downvoted.'
					: data.canDownvote
						? null
						: 'Downvoting unlocks at 50 karma.'}
				orientation="horizontal"
				onvote={onVote}
			/>
			<a class="act" href="#comments">
				<MessageSquare size={16} strokeWidth={1.5} aria-hidden="true" />
				<span class="word">Comment</span>
			</a>
			<span class="spacer"></span>
			{#if data.signedIn}
				<button
					type="button"
					class="act icon"
					aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark'}
					aria-pressed={bookmarked}
					onclick={toggleBookmark}
				>
					{#if bookmarked}<BookmarkCheck size={18} strokeWidth={1.5} />{:else}<Bookmark
							size={18}
							strokeWidth={1.5}
						/>{/if}
				</button>
			{/if}
			<button type="button" class="act icon" aria-label="Share" onclick={() => (shareOpen = true)}>
				<Share2 size={18} strokeWidth={1.5} />
			</button>
			{#if menu.length}
				<Menu label="More actions" items={menu} onselect={postAction}>
					{#snippet trigger()}<Ellipsis size={18} strokeWidth={1.5} />{/snippet}
				</Menu>
			{/if}
		</footer>
	{/if}
</article>

{#if extras && post.build && !gone}
	<div class="build-extras">
		{#if post.build.invited}<CollabInvite buildId={post.id} />{/if}
		{#if post.isOwn}
			<OwnerBar
				buildId={post.id}
				status={post.build.status}
				featured={post.build.featured}
				feedbackPrivate={post.build.feedbackPrivate}
				queued={post.build.queued}
				queueCredits={extras.queueCredits}
				collaborators={post.build.collaborators}
				ondelete={() => postAction('delete')}
			/>
		{/if}
		<FeedbackPanel
			buildId={post.id}
			buildName={post.build.name}
			buildUrl={post.url}
			summary={extras.summary}
			top={extras.topFeedback}
			more={extras.moreFeedback}
			myFeedbackId={extras.myFeedbackId}
			canReview={extras.canReview}
			isAuthor={post.isOwn}
			signedIn={data.signedIn}
			{signInHref}
			onreport={(id) => {
				reportTarget = { kind: 'feedback', id };
				reportOpen = true;
			}}
		/>
		{#if extras.hubDevlogs.length}
			<section class="timeline" aria-labelledby="devlogs-title">
				<h2 id="devlogs-title">Devlogs</h2>
				<ol>
					{#each extras.hubDevlogs as d (d.id)}
						<li>
							<a href={d.url}>{d.title}</a>
							<span class="muted"><RelativeTime at={d.createdAt} /></span>
							{#if d.excerpt}<p>{d.excerpt}</p>{/if}
						</li>
					{/each}
				</ol>
				{#if post.build.hub}<a href="/hub/{post.build.hub.slug}">See the whole hub</a>{/if}
			</section>
		{/if}
		{#if extras.mentions.length}
			<section class="timeline" aria-labelledby="mentions-title">
				<h2 id="mentions-title">Posts that link this build</h2>
				<ul>
					{#each extras.mentions as m (m.id)}
						<li>
							<a href={m.url}>{m.title || 'A post'}</a> <span class="muted">by {m.authorName}</span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
{/if}

<section class="comments" id="comments" aria-labelledby="comments-title">
	<header class="chead">
		<h2 id="comments-title">
			Comments <span class="ccount">{post.commentCount}</span>
		</h2>
		{#if !data.thread && comments.length > 1}
			<Tabs
				label="Sort comments"
				variant="segmented"
				active={data.sort}
				tabs={[
					{ id: 'best', label: 'Best', href: `${post.url}?sort=best#comments` },
					{ id: 'newest', label: 'Newest', href: `${post.url}?sort=newest#comments` },
					{ id: 'oldest', label: 'Oldest', href: `${post.url}?sort=oldest#comments` }
				]}
			/>
		{/if}
	</header>

	{#if post.isLocked}
		<p class="notice">
			<Lock size={16} strokeWidth={1.5} aria-hidden="true" /> Comments are locked
		</p>
	{/if}

	{#if data.canComment}
		<CommentBox
			postId={post.id}
			label={isDiscussion ? 'Join the discussion' : 'Add a comment'}
			placeholder={isDiscussion ? 'Join the discussion' : 'Add a comment'}
			onposted={refreshComments}
			uploads={data.uploads}
			giphy={data.giphy}
		/>
	{:else if !data.signedIn && !gone && !post.isLocked}
		<p class="muted"><a href={signInHref}>Sign in</a> to comment.</p>
	{/if}

	{#if data.thread}
		<a class="back" href="{post.url}#comments">← Back to all comments</a>
	{/if}

	{#if comments.length === 0 && !gone}
		<p class="muted">No comments yet.</p>
	{:else}
		<ol class="thread">
			{#each comments as c (c.id)}
				<Comment
					comment={c}
					postId={post.id}
					postUrl={post.url}
					signedIn={data.signedIn}
					canReply={data.canComment}
					canDownvote={data.canDownvote}
					topAnswerId={post.topAnswerId}
					viewerIsOp={post.isOwn}
					{isDiscussion}
					community={post.community?.slug ?? null}
					{editing}
					onvote={commentVote}
					onaction={commentAction}
					onposted={refreshComments}
				/>
			{/each}
		</ol>
		{#if !data.thread}
			<LoadMore
				hasMore={!!commentCursor}
				loading={loadingMore}
				error={moreError}
				onmore={moreComments}
			/>
		{/if}
	{/if}
</section>

<ShareSheet bind:open={shareOpen} url={post.url} title={post.title ?? 'A post on cleed.'} />

{#if reportTarget}
	<ReportDialog
		bind:open={reportOpen}
		target={reportTarget.kind}
		{reasons}
		onsubmit={({ reason, note }) =>
			sendReport(`${reportTarget!.kind}:${reportTarget!.id}`, reason, note)}
	/>
{/if}

<Dialog
	bind:open={deleteOpen}
	title={deleteComment ? 'Delete comment?' : 'Delete post?'}
	variant="danger"
	confirmLabel={deleteComment ? 'Delete comment' : 'Delete post'}
	submitting={deleting}
	onconfirm={confirmDelete}
>
	<p>
		{deleteComment
			? 'Replies stay readable under a “[deleted]” stub.'
			: 'Comments stay readable under a “Deleted by author” stub.'}
	</p>
</Dialog>

<PushPrompt bind:open={pushOpen} />
{#if data.offerListing}
	<Dialog
		bind:open={listingOpen}
		title="Post this on the leaderboard?"
		variant="confirm"
		confirmLabel="List it"
		cancelLabel="Not now"
		onconfirm={() => goto(`/discover/new?build=${post.id}`)}
	>
		<p>
			List {post.build?.name ?? 'your build'} on Discover builds, where members upvote builds each day,
			week, month and of all time. It takes a tagline and a short description. You can list it later from
			the build page too.
		</p>
	</Dialog>
{/if}

<style>
	.post,
	.comments {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		padding: var(--space-2) 0;
	}

	.comments {
		gap: var(--space-5);
		margin-top: var(--space-6);
		padding-bottom: var(--space-7);
	}

	.crumbs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.crumbs a {
		color: inherit;
		text-decoration: none;
	}

	.crumbs a:hover {
		color: var(--text);
		text-decoration: underline;
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
		line-height: 1.2;
		letter-spacing: var(--tracking-title);
		overflow-wrap: anywhere;
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
	}

	.stub,
	.notice {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.author {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.who {
		flex: 1;
		min-width: 0;
	}

	.who .muted {
		font-size: var(--text-caption);
	}

	.name {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-secondary);
		font-weight: 550;
	}

	.name a {
		color: inherit;
		text-decoration: none;
	}

	.name a:hover {
		text-decoration: underline;
	}

	.one {
		margin-top: calc(-1 * var(--space-2));
		color: var(--muted);
		font-size: 16px;
	}

	.build {
		display: grid;
		gap: var(--space-5);
		margin-block: var(--space-2);
	}

	.cover {
		display: grid;
		place-items: center;
		aspect-ratio: 1200 / 630;
		overflow: hidden;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--well);
	}

	.cover img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.facts {
		display: grid;
		margin: 0;
		border-top: 1px solid var(--rule);
		font-size: var(--text-secondary);
	}

	.facts > div {
		display: grid;
		grid-template-columns: 96px minmax(0, 1fr);
		align-items: center;
		gap: var(--space-3);
		min-height: 40px;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}

	.facts dt {
		color: var(--muted);
	}

	.facts dd {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-3);
		min-width: 0;
		margin: 0;
	}

	.status {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		color: var(--text);
		text-transform: capitalize;
	}

	.status::before {
		width: 6px;
		height: 6px;
		background: var(--muted);
		content: '';
	}

	.status.launched::before {
		background: var(--accent);
	}

	.links,
	.stack {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.links a {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: 28px;
		color: var(--text);
		text-transform: capitalize;
	}

	.stack {
		gap: var(--space-2);
	}

	.stack a {
		display: inline-flex;
		align-items: center;
		min-height: 26px;
		padding: 0 var(--space-2);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--text);
		font-size: var(--text-caption);
		text-decoration: none;
	}

	.stack a:hover {
		border-color: var(--muted);
	}

	.build-extras {
		display: grid;
		gap: var(--space-6);
		margin-top: var(--space-5);
	}

	.timeline {
		display: grid;
		gap: var(--space-3);
	}

	.timeline ol,
	.timeline ul {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.timeline li {
		display: grid;
		grid-template-columns: 84px minmax(0, 1fr);
		gap: 2px var(--space-4);
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
		font-size: var(--text-secondary);
	}

	.timeline ol li > a {
		grid-column: 2;
		grid-row: 1;
		color: var(--text);
		font-weight: 500;
		text-decoration: none;
	}

	.timeline ol li > a:hover {
		text-decoration: underline;
	}

	.timeline ol li > .muted {
		grid-column: 1;
		grid-row: 1;
	}

	.timeline li > p {
		grid-column: 2;
		color: var(--muted);
	}

	.timeline ul li {
		display: block;
	}

	.timeline > a {
		justify-self: start;
		font-size: var(--text-secondary);
	}

	.gallery {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-2);
		margin-block: var(--space-3);
	}

	.gallery.single {
		grid-template-columns: minmax(0, 1fr);
	}

	.link-card {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4);
		overflow-wrap: anywhere;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		color: var(--text);
		font-size: var(--text-secondary);
		text-decoration: none;
	}

	.link-card:hover {
		border-color: var(--rule-strong);
	}

	.ai-review {
		display: grid;
		gap: var(--space-2);
	}

	.ai-review-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.labels {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.mode {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1);
		padding: var(--space-1) 0;
		border-block: 1px solid var(--rule);
	}

	.spacer {
		flex: 1;
	}

	@media (width < 420px) {
		.actions {
			gap: 0;
		}

		.word {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}

	.act {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-width: var(--tap);
		min-height: var(--tap);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-secondary);
		text-decoration: none;
		cursor: pointer;
	}

	.act:hover {
		background: var(--hover);
		color: var(--text);
	}

	.act:focus-visible,
	.link-card:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.chead {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.chead h2 {
		font-size: var(--text-card-title);
	}

	.ccount {
		color: var(--muted);
		font-weight: 400;
	}

	.thread {
		display: grid;
		gap: 0;
		margin: 0;
		padding: 0;
	}

	.back {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		font-size: var(--text-secondary);
	}
</style>
