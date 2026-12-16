<!--
  Signed-in home feed (build-spec › Home feed): tabs, Top window, flair chips, Hide Mature,
  composer prompt, cards with actions, Load more, the "N new posts" pill and empty, filtered
  and error states. Each page is 25 cards loaded with a keyset cursor from /api/feed.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ArrowUp, Rocket, Trophy } from '@lucide/svelte';
	import { SHOW_SHIP_FRIDAY } from '#lib/shared/features.ts';
	import Tabs from '#lib/components/Tabs.svelte';
	import FlairChip from '#lib/components/FlairChip.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import PostCard from '#lib/components/PostCard.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Button from '#lib/components/Button.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import ReportDialog from '#lib/components/ReportDialog.svelte';
	import { api } from '#lib/client/api.ts';
	import { cardAction, deletePost, sendReport, vote } from '#lib/client/post-actions.ts';
	import { FLAIRS, type Flair } from '#lib/shared/catalog.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { PostCardData } from '#lib/shared/view-types.ts';

	type Suggest = {
		people: { id: string; handle: string; displayName: string; oneLiner: string | null }[];
		communities: { id: string; slug: string; name: string; oneLiner: string | null }[];
	};
	type Props = {
		tab: 'following' | 'latest' | 'top' | 'discussions';
		window: 'today' | 'week' | 'month' | 'all';
		flairs: Flair[];
		hideMature: boolean;
		canSeeMature: boolean;
		canDownvote: boolean;
		items: PostCardData[];
		nextCursor: string | null;
		feedError: boolean;
		loadedAt: number;
		suggest: Suggest | null;
		me: { name: string; avatarUrl?: string | null };
	};
	let props: Props = $props();

	const POLL_MS = 60_000;
	const UPVOTE_ONLY = new Set<Flair>(['show_and_tell', 'devlog']);

	// The server data seeds local state; navigation (tab or filter change) replaces it.
	let items = $state<PostCardData[]>([]);
	let cursor = $state<string | null>(null);
	let since = $state(0);
	let loadingMore = $state(false);
	let moreError = $state<string | null>(null);
	let newCount = $state(0);
	$effect.pre(() => {
		const fresh = props.items;
		untrack(() => {
			items = fresh;
			cursor = props.nextCursor;
			since = props.loadedAt;
			newCount = 0;
			moreError = null;
		});
	});

	let reportOpen = $state(false);
	let reportTarget = $state<PostCardData | null>(null);
	let deleteTarget = $state<PostCardData | null>(null);
	let deleteOpen = $state(false);
	let deleting = $state(false);
	let followed = $state<string[]>([]);

	const TABS = [
		{ id: 'following', label: 'Following' },
		{ id: 'latest', label: 'Latest' },
		{ id: 'top', label: 'Top' },
		{ id: 'discussions', label: 'Discussions' }
	];
	const WINDOWS = [
		{ id: 'today', label: 'Today' },
		{ id: 'week', label: 'Week' },
		{ id: 'month', label: 'Month' },
		{ id: 'all', label: 'All' }
	];
	const reasons = REPORT_REASONS.map((r) => ({ value: r.id, label: r.label }));
	const filtered = $derived(props.flairs.length > 0 || props.hideMature);

	function query(over: Record<string, string | null>): URLSearchParams {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- built and serialised at once, never stored
		const p = new URLSearchParams();
		p.set('tab', props.tab);
		if (props.tab === 'top') p.set('window', props.window);
		if (props.flairs.length) p.set('flair', props.flairs.join(','));
		if (props.hideMature) p.set('mature', 'hide');
		for (const [k, v] of Object.entries(over)) {
			if (v === null) p.delete(k);
			else p.set(k, v);
		}
		return p;
	}
	const tabHref = (id: string) =>
		`/?${query({ tab: id, window: id === 'top' ? props.window : null })}`;

	function navigate(over: Record<string, string | null>) {
		void goto(`/?${query(over)}`, { reset: false });
	}
	function toggleFlair(f: Flair) {
		const next = props.flairs.includes(f)
			? props.flairs.filter((x) => x !== f)
			: [...props.flairs, f];
		navigate({ flair: next.length ? next.join(',') : null });
	}
	function clearFilters() {
		navigate({ flair: null, mature: null });
	}

	async function more() {
		if (!cursor || loadingMore) return;
		loadingMore = true;
		moreError = null;
		const res = await api<{ items: PostCardData[]; nextCursor: string | null }>(
			`/feed?${query({ cursor })}`
		);
		loadingMore = false;
		if (!res.ok) {
			moreError =
				res.code === 'offline' ? 'You’re offline. Try again when you’re back.' : res.message;
			return;
		}
		const seen = new Set(items.map((p) => p.id));
		items = [...items, ...res.data.items.filter((p) => !seen.has(p.id))];
		cursor = res.data.nextCursor;
	}

	// "N new posts" pill: Latest and Following only, polled while the tab is visible.
	$effect(() => {
		if (props.tab !== 'latest' && props.tab !== 'following') return;
		const timer = setInterval(async () => {
			if (document.visibilityState !== 'visible') return;
			const res = await api<{ newCount: number }>(`/feed?${query({ since: String(since) })}`);
			if (res.ok) newCount = res.data.newCount;
		}, POLL_MS);
		return () => clearInterval(timer);
	});

	async function showNew() {
		const res = await api<{ items: PostCardData[]; nextCursor: string | null }>(
			`/feed?${query({})}`
		);
		if (!res.ok) return;
		const fresh = res.data.items;
		const ids = new Set(fresh.map((p) => p.id));
		items = [...fresh, ...items.filter((p) => !ids.has(p.id))];
		// The newest post's own (server) time, so a device clock that's off can't skew the count (L1).
		since = Math.max(since, ...fresh.map((p) => p.createdAt));
		newCount = 0;
		window.scrollTo({ top: 0, behavior: 'smooth' });
		document.getElementById('feed-start')?.focus({ preventScroll: true });
	}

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
		if (!props.canDownvote) return 'Downvoting unlocks at 50 karma.';
		return null;
	}

	async function confirmDelete() {
		if (!deleteTarget) return;
		deleting = true;
		const ok = await deletePost(deleteTarget, hooks);
		deleting = false;
		if (ok) deleteOpen = false;
	}

	async function toggleFollow(id: string) {
		const on = !followed.includes(id);
		const res = await api('/follow', {
			method: on ? 'POST' : 'DELETE',
			body: { type: 'user', id }
		});
		if (res.ok) followed = on ? [...followed, id] : followed.filter((x) => x !== id);
	}
</script>

<div class="feed">
	<a class="composer" href="/new">
		<Avatar name={props.me.name} src={props.me.avatarUrl} size={32} decorative />
		<span>What did you ship today?</span>
	</a>

	<!-- Phones have no left nav, so Discover builds (and Ship Friday, when shown) get links here. -->
	<nav class="phone-links" aria-label="Explore builds">
		{#if SHOW_SHIP_FRIDAY}<a href="/ship-friday">
				<Rocket size={16} strokeWidth={1.5} aria-hidden="true" />Ship Friday
			</a>{/if}
		<a href="/discover"><Trophy size={16} strokeWidth={1.5} aria-hidden="true" />Discover builds</a>
	</nav>

	<Tabs label="Feeds" active={props.tab} tabs={TABS.map((t) => ({ ...t, href: tabHref(t.id) }))} />

	{#if props.tab === 'top'}
		<Tabs
			variant="segmented"
			label="Time range"
			active={props.window}
			tabs={WINDOWS}
			onselect={(id) => navigate({ window: id })}
		/>
	{/if}

	<div class="filters" role="group" aria-label="Filters">
		<div class="chips">
			<button
				type="button"
				class="all"
				aria-pressed={props.flairs.length === 0}
				onclick={() => props.flairs.length && clearFilters()}
			>
				All
			</button>
			{#each FLAIRS as f (f.id)}
				<FlairChip
					flair={f.id}
					selectable
					selected={props.flairs.includes(f.id)}
					onclick={() => toggleFlair(f.id)}
				/>
			{/each}
		</div>
		{#if props.canSeeMature}
			<span class="divider" aria-hidden="true"></span>
			<Toggle
				checked={props.hideMature}
				onchange={(on) => navigate({ mature: on ? 'hide' : null })}
			>
				Hide Mature
			</Toggle>
		{/if}
	</div>

	<div class="pill-slot" aria-live="polite">
		{#if newCount > 0}
			<button type="button" class="pill" onclick={showNew}>
				<ArrowUp size={16} strokeWidth={1.5} aria-hidden="true" />
				{newCount > 25 ? '25+' : newCount} new {newCount === 1 ? 'post' : 'posts'}
			</button>
		{/if}
	</div>

	<span id="feed-start" tabindex="-1" class="visually-hidden">Feed</span>

	{#if props.feedError}
		<EmptyState
			title="Couldn’t load the feed"
			text="Something went wrong on our side. Try again in a minute."
		>
			{#snippet action()}
				<Button onclick={() => location.reload()}>Try again</Button>
			{/snippet}
		</EmptyState>
	{:else if items.length === 0 && props.suggest}
		<section class="suggest" aria-labelledby="suggest-title">
			<h2 id="suggest-title">Suggested people</h2>
			<ul>
				{#each props.suggest.people as p (p.id)}
					<li>
						<Avatar name={p.displayName} size={32} decorative />
						<div class="who">
							<a href="/@{p.handle}">{p.displayName}</a>
							{#if p.oneLiner}<span class="muted">{p.oneLiner}</span>{/if}
						</div>
						<Button
							size="sm"
							variant={followed.includes(p.id) ? 'secondary' : 'primary'}
							aria-pressed={followed.includes(p.id)}
							onclick={() => toggleFollow(p.id)}
						>
							{followed.includes(p.id) ? 'Following' : 'Follow'}
						</Button>
					</li>
				{/each}
			</ul>
			{#if props.suggest.communities.length}
				<h2>Suggested communities</h2>
				<ul>
					{#each props.suggest.communities as c (c.id)}
						<li>
							<div class="who">
								<a href="/c/{c.slug}">{c.name}</a>
								{#if c.oneLiner}<span class="muted">{c.oneLiner}</span>{/if}
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{:else if items.length === 0 && cursor}
		<!-- Everything on this page was hidden for this member (mutes, blocks, muted words), but
		     more pages exist (L13). -->
		<p class="muted">Posts here are hidden by your mutes and blocks.</p>
		<LoadMore hasMore loading={loadingMore} error={moreError} onmore={more} />
	{:else if items.length === 0 && filtered}
		<EmptyState title="Nothing with these filters.">
			{#snippet action()}
				<Button onclick={clearFilters}>Clear filters</Button>
			{/snippet}
		</EmptyState>
	{:else if items.length === 0}
		<EmptyState title="Nothing here yet.">
			{#snippet action()}
				<Button href="/new">What did you ship today?</Button>
			{/snippet}
		</EmptyState>
	{:else}
		<div class="list">
			{#each items as post (post.id)}
				<PostCard
					{post}
					matureMode={props.canSeeMature ? 'blurred' : 'hidden'}
					downvoteBlocked={downvoteBlocked(post)}
					onvote={(v, reason) => vote(post, v, reason, hooks)}
					onaction={(a) => cardAction(a, post, hooks)}
				/>
			{/each}
		</div>
		<LoadMore hasMore={!!cursor} loading={loadingMore} error={moreError} onmore={more} />
	{/if}
</div>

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

<svelte:head>
	<title>Home · cleed.</title>
	{#if page.url.search}<meta name="robots" content="noindex" />{/if}
</svelte:head>

<style>
	.feed {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		padding-bottom: var(--space-7);
	}

	.composer {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 52px;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius);
		background: var(--well);
		color: var(--muted);
		font-size: var(--text-secondary);
		text-decoration: none;
	}

	.composer:hover {
		border-color: var(--rule-strong);
		text-decoration: none;
	}

	.composer:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.phone-links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}

	.phone-links a {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		color: var(--muted);
		font-size: var(--text-secondary);
		text-decoration: none;
	}

	.phone-links a:hover {
		color: var(--text);
	}

	@media (width >= 768px) {
		.phone-links {
			display: none;
		}
	}

	.filters {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		margin-top: calc(-1 * var(--space-2));
	}

	.chips {
		display: flex;
		flex: 1;
		gap: 2px;
		min-width: 0;
		overflow-x: auto;
		scrollbar-width: none;
	}

	.chips::-webkit-scrollbar {
		display: none;
	}

	@media (width >= 768px) {
		.filters {
			flex-wrap: wrap;
		}

		.chips {
			flex-wrap: wrap;
			overflow: visible;
		}
	}

	.all {
		position: relative;
		flex: none;
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-secondary);
		cursor: pointer;
	}

	.all::before {
		position: absolute;
		inset: -7px 0;
		content: '';
	}

	.all:hover {
		background: var(--hover);
		color: var(--text);
	}

	.all[aria-pressed='true'] {
		background: var(--raised);
		color: var(--text);
		font-weight: 550;
	}

	.divider {
		flex: none;
		width: 1px;
		height: 20px;
		background: var(--rule);
	}

	.filters :global(.toggle),
	.filters :global(label) {
		flex: none;
		font-size: var(--text-secondary);
	}

	.pill-slot {
		position: sticky;
		top: calc(var(--topbar-height) + var(--space-3));
		z-index: var(--z-menu);
		display: flex;
		justify-content: center;
		height: 0;
	}

	.pill {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: 36px;
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius);
		background: var(--primary);
		color: var(--on-primary);
		font: inherit;
		font-size: var(--text-secondary);
		font-weight: 550;
		cursor: pointer;
	}

	.pill:hover {
		background: var(--primary-hover);
	}

	.pill:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.list {
		display: grid;
		border-top: 1px solid var(--rule);
	}

	.suggest h2 {
		margin: 0 0 var(--space-3);
		font-size: var(--text-small-heading);
	}

	.suggest ul {
		display: grid;
		margin: 0 0 var(--space-6);
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.suggest li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	.who {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	.who a {
		color: inherit;
		font-weight: 550;
		text-decoration: none;
	}

	.who a:hover {
		text-decoration: underline;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
