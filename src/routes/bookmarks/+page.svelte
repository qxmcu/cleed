<!--
  Bookmarks (build-spec › Routes: saved items). Tabs: Posts, News. States: loading more, empty,
  error, signed out (redirects to sign-in).
-->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import PostList from '#lib/components/post/PostList.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PostCardData } from '#lib/shared/view-types.ts';
	import type { SavedNews } from '#lib/server/content/bookmarks.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let posts = $state<PostCardData[]>([]);
	let news = $state<SavedNews[]>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	$effect.pre(() => {
		posts = [...data.posts];
		news = [...data.news];
		cursor = data.nextCursor;
	});

	const tabs = [
		{ id: 'posts', label: 'Posts', href: '/bookmarks' },
		{ id: 'news', label: 'News', href: '/bookmarks?tab=news' }
	];

	async function more() {
		if (!cursor) return;
		loading = true;
		const res = await api<{ posts: PostCardData[]; news: SavedNews[]; nextCursor: string | null }>(
			`/bookmarks?tab=${data.tab}&cursor=${encodeURIComponent(cursor)}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		moreError = null;
		posts = [...posts, ...res.data.posts];
		news = [...news, ...res.data.news];
		cursor = res.data.nextCursor;
	}
</script>

<svelte:head>
	<title>Bookmarks · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<section class="bookmarks" aria-labelledby="bm-h">
	<h1 id="bm-h">Bookmarks</h1>
	<Tabs {tabs} active={data.tab} label="Saved items" />
	{#if data.failed}
		<EmptyState
			illustration="server-error"
			title="Bookmarks aren’t loading"
			text="Something broke on our side. It's been logged."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else if data.tab === 'posts' && !posts.length}
		<EmptyState
			illustration="empty-feed"
			title="Nothing saved yet"
			text="Tap the bookmark on any post to keep it here."
		/>
	{:else if data.tab === 'news' && !news.length}
		<EmptyState
			illustration="empty-feed"
			title="No saved stories"
			text="Bookmark a story on the News page to read it later."
		/>
	{:else}
		{#if data.tab === 'posts'}
			<PostList
				bind:items={posts}
				canSeeMature={data.canSeeMature}
				canDownvote={data.canDownvote}
				label="Saved posts"
			/>
		{:else}
			<ul class="news">
				{#each news as n (n.id)}
					<li>
						<a href={n.url}>{n.title}</a>
						<span class="muted">{n.source} · saved <RelativeTime at={n.savedAt} /></span>
					</li>
				{/each}
			</ul>
		{/if}
		<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
	{/if}
</section>

<style>
	.bookmarks {
		display: grid;
		gap: var(--space-3);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.news {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.news li {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.news a {
		color: var(--paper);
		font-weight: 600;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
