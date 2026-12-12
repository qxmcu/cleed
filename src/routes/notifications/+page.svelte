<!--
  /notifications (build-spec › Notifications): All · Feedback · Replies · Mentions · Mod,
  "Mark all as read", grouped items, per-item menu (mark read, turn off in the bell),
  Load more. Kept for 30 days. Empty: "Nothing yet. Post a build to get feedback."
-->
<script lang="ts">
	import Tabs from '#lib/components/Tabs.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import NotificationRow from '#lib/components/notify/NotificationRow.svelte';
	import { api } from '#lib/client/api.ts';
	import { markRead, turnOffBell } from '#lib/client/notifications.ts';
	import type { NotificationItem } from '#lib/shared/view-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let items = $state<NotificationItem[]>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	$effect.pre(() => {
		items = data.items;
		cursor = data.nextCursor;
	});

	const TABS = [
		{ id: 'all', label: 'All' },
		{ id: 'feedback', label: 'Feedback' },
		{ id: 'replies', label: 'Replies' },
		{ id: 'mentions', label: 'Mentions' },
		{ id: 'mod', label: 'Mod' }
	].map((t) => ({ ...t, href: t.id === 'all' ? '/notifications' : `/notifications?tab=${t.id}` }));

	const anyUnread = $derived(items.some((n) => !n.read));

	async function more() {
		if (!cursor) return;
		loading = true;
		moreError = null;
		const res = await api<{ items: NotificationItem[]; nextCursor: string | null }>(
			`/notifications?tab=${data.tab}&cursor=${encodeURIComponent(cursor)}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		items = [...items, ...res.data.items];
		cursor = res.data.nextCursor;
	}

	function open(n: NotificationItem) {
		if (!n.read) void markRead([n.id]);
	}

	async function action(n: NotificationItem, a: 'read' | 'off') {
		if (a === 'read') {
			if (await markRead([n.id]))
				items = items.map((x) => (x.id === n.id ? { ...x, read: true } : x));
		} else await turnOffBell(n.type);
	}

	async function readAll() {
		if (await markRead('all')) items = items.map((x) => ({ ...x, read: true }));
	}
</script>

<svelte:head><title>Notifications · cleed.</title></svelte:head>

<div class="page">
	<header class="head">
		<h1>Notifications</h1>
		{#if anyUnread}
			<Button size="sm" variant="ghost" onclick={readAll}>Mark all as read</Button>
		{/if}
	</header>

	<Tabs label="Notification types" tabs={TABS} active={data.tab} />

	{#if data.loadError}
		<EmptyState
			illustration="server-error"
			title="Couldn’t load notifications"
			text="Something went wrong on our side. Try again in a minute."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else if items.length === 0}
		<EmptyState
			illustration="empty-notifications"
			title="Nothing yet. Post a build to get feedback."
		>
			{#snippet action()}<Button href="/new?type=build">Post a build</Button>{/snippet}
		</EmptyState>
	{:else}
		<ul class="list">
			{#each items as n (n.id)}
				<NotificationRow
					item={n}
					canTurnOff={(data.bellSettable as string[]).includes(n.type)}
					onopen={open}
					onaction={action}
				/>
			{/each}
		</ul>
		<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		min-width: 0;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	.list {
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-1);
	}
</style>
