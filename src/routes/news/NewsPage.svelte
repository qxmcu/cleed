<!--
  News (build-spec › Screens › News): tabs For you (members) · Latest · Most discussed, filter
  chips All, India, AI, Security, Web, Open source; news cards with Read / Read at source,
  Discuss, bookmark and "Why you see this" + "Less like this". States: loading more, empty for
  the filters, no interests yet, error, signed out (no For you tab).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { Check } from '@lucide/svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import NewsCard from '#lib/components/NewsCard.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import Button from '#lib/components/Button.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { markRead, readIds, syncOncePerSession, tally } from '#lib/client/news-reads.ts';
	import { NEWS_FILTERS } from '#lib/shared/news.ts';
	import type { NewsCardData } from '#lib/shared/view-types.ts';
	import type { NewsPage } from '#lib/server/news/feed.ts';
	import type { loadNews } from './load.ts';

	let { data }: { data: Awaited<ReturnType<typeof loadNews>> } = $props();

	let items = $state<NewsCardData[]>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	let read = $state(new Set<string>());
	$effect.pre(() => {
		items = data.page?.items ?? [];
		cursor = data.page?.nextCursor ?? null;
		moreError = null;
	});
	onMount(() => {
		read = readIds();
		void syncOncePerSession(data.learn);
	});

	const query = (tab: string, topic: string) => {
		const base = tab === 'for-you' ? '/news/for-you' : '/news';
		const parts = [
			...(tab !== 'for-you' ? [`tab=${tab}`] : []),
			...(topic ? [`topic=${encodeURIComponent(topic)}`] : [])
		];
		return parts.length ? `${base}?${parts.join('&')}` : base;
	};
	const tabs = $derived([
		...(data.signedIn
			? [{ id: 'for-you', label: 'For you', href: query('for-you', data.topic) }]
			: []),
		{ id: 'latest', label: 'Latest', href: query('latest', data.topic) },
		{ id: 'discussed', label: 'Most discussed', href: query('discussed', data.topic) }
	]);

	async function more() {
		if (!cursor) return;
		loading = true;
		const topic = data.topic ? `&topic=${encodeURIComponent(data.topic)}` : '';
		const res = await api<NewsPage>(
			`/news?tab=${data.tab}&cursor=${encodeURIComponent(cursor)}${topic}`
		);
		loading = false;
		if (!res.ok) {
			moreError = res.message;
			return;
		}
		moreError = null;
		const seen = new Set(items.map((i) => i.id));
		items = [...items, ...res.data.items.filter((i) => !seen.has(i.id))];
		cursor = res.data.nextCursor;
	}

	async function action(item: NewsCardData, a: 'bookmark' | 'less' | 'discuss') {
		if (!data.signedIn) {
			void goto(`/signin?next=${encodeURIComponent(location.pathname + location.search)}`);
			return;
		}
		if (a === 'discuss') {
			if (data.learn) tally(item.topicIds ?? []);
			void goto(`/new?type=discussion&news=${item.id}`);
		} else if (a === 'bookmark') {
			const on = !item.bookmarked;
			items = items.map((i) => (i.id === item.id ? { ...i, bookmarked: on } : i));
			const res = await api(`/news/${item.id}/bookmark`, { body: { on } });
			if (!res.ok) {
				items = items.map((i) => (i.id === item.id ? { ...i, bookmarked: !on } : i));
				toast('error', res.message);
			} else toast('success', on ? 'Saved to bookmarks' : 'Removed from bookmarks');
		} else {
			const before = items;
			items = items.filter((i) => i.id !== item.id);
			const res = await api(`/news/${item.id}/less-like-this`, { method: 'POST' });
			if (!res.ok) {
				items = before;
				toast('error', res.message);
			} else toast('success', 'Got it. You’ll see less like this.');
		}
	}

	function opened(e: MouseEvent, item: NewsCardData) {
		const link = (e.target as HTMLElement).closest('a');
		if (!link) return;
		markRead(item.id, item.topicIds ?? [], data.learn);
		read = new Set([...read, item.id]);
	}
</script>

<svelte:head>
	<title>News · cleed.</title>
	<meta
		name="description"
		content="Official updates and respected tech news for builders, with AI briefs and Cleed discussions."
	/>
	<link rel="canonical" href="/news" />
	<link rel="alternate" type="application/rss+xml" title="News · cleed." href="/news/rss.xml" />
</svelte:head>

<section class="news-page" aria-labelledby="news-h">
	<h1 id="news-h">News</h1>
	<Tabs {tabs} active={data.tab} label="News tabs" />
	<div class="chips" role="group" aria-label="Topics">
		{#each NEWS_FILTERS as f (f.id)}
			<a
				class="chip"
				class:selected={data.topic === f.id}
				aria-current={data.topic === f.id ? 'true' : undefined}
				href={query(data.tab, f.id)}
				data-sveltekit-noscroll
			>
				{#if data.topic === f.id}<Check size={14} strokeWidth={2} aria-hidden="true" />{/if}
				{f.label}
			</a>
		{/each}
	</div>

	{#if data.failed}
		<EmptyState
			title="News isn’t loading right now"
			text="Something broke on our side. It's been logged."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else if data.page?.noInterests}
		<EmptyState title="Pick a few interests" text="For you ranks news by the topics you follow.">
			{#snippet action()}<Button href="/settings/preferences">Choose interests</Button>{/snippet}
		</EmptyState>
	{:else if !items.length}
		<EmptyState
			title={data.tab === 'discussed' ? 'No discussions yet' : 'No news for these filters'}
			text={data.tab === 'discussed'
				? 'Start one with Discuss on any news item.'
				: 'Try All, or another tab.'}
		/>
	{:else}
		<ul class="list">
			{#each items as item (item.id)}
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
				<li onclick={(e) => opened(e, item)}>
					<NewsCard item={{ ...item, read: read.has(item.id) }} onaction={(a) => action(item, a)} />
				</li>
			{/each}
		</ul>
		<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
	{/if}
</section>

<style>
	.news-page {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	.chips {
		display: flex;
		gap: var(--space-2);
		overflow-x: auto;
		padding-bottom: var(--space-1);
		scrollbar-width: none;
	}

	.chip {
		position: relative;
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 500;
		text-decoration: none;
		white-space: nowrap;
	}

	.chip::before {
		content: '';
		position: absolute;
		inset: -7px 0;
	}

	.chip:hover {
		border-color: var(--muted);
		color: var(--text);
	}

	.chip:active {
		background: var(--pressed);
	}

	.chip.selected {
		border-color: var(--text);
		background: var(--raised);
		color: var(--text);
		font-weight: 550;
	}

	.list {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}
</style>
