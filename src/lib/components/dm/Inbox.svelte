<!--
  The Messages list: Chats and Requests, newest first, 25 at a time. A row shows the other
  person, the last message (or "Photo" / "Message deleted"), unread count and the Trusted
  colleague badge. Requests you sent show "Waiting to accept".
-->
<script lang="ts">
	import { page } from '$app/state';
	import { BellOff, ShieldCheck, Users } from '@lucide/svelte';
	import Button from '../Button.svelte';
	import Avatar from '../Avatar.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import EmptyState from '../EmptyState.svelte';
	import LoadMore from '../LoadMore.svelte';
	import Tabs from '../Tabs.svelte';
	import { api } from '#lib/client/api.ts';
	import type { inbox } from '#lib/server/dm/service.ts';

	type List = Awaited<ReturnType<typeof inbox>>;
	type Props = {
		folder: 'inbox' | 'requests';
		list: List;
		counts: { chats: number; requests: number };
		error?: boolean;
		activeId?: string | null;
	};
	let { folder, list, counts, error = false, activeId = null }: Props = $props();

	let extra = $state<List['items']>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	$effect.pre(() => {
		// A new first page (navigation or invalidation) resets the extra pages.
		void list;
		extra = [];
		cursor = list.nextCursor;
	});
	const items = $derived([
		...list.items,
		...extra.filter((x) => !list.items.some((y) => y.id === x.id))
	]);

	async function more() {
		if (!cursor) return;
		loading = true;
		moreError = null;
		const res = await api<List>(`/dm?folder=${folder}&cursor=${encodeURIComponent(cursor)}`);
		loading = false;
		if (!res.ok) {
			moreError = res.message;
			return;
		}
		extra = [...extra, ...res.data.items];
		cursor = res.data.nextCursor;
	}
	const qs = $derived(page.url.searchParams.get('folder') === 'requests' ? '?folder=requests' : '');
</script>

<section class="inbox" aria-labelledby="inbox-h">
	<div class="head">
		<h1 id="inbox-h" class="title">Messages</h1>
		<Button size="sm" href="/messages/new-group">
			{#snippet icon()}<Users size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
			New group
		</Button>
	</div>
	<Tabs
		label="Message folders"
		active={folder}
		tabs={[
			{ id: 'inbox', label: 'Chats', href: '/messages', count: counts.chats || undefined },
			{
				id: 'requests',
				label: 'Requests',
				href: '/messages?folder=requests',
				count: counts.requests || undefined
			}
		]}
	/>
	{#if error}
		<p class="error" role="alert">Couldn’t load your messages. Check your connection and reload.</p>
	{:else if !items.length}
		<EmptyState
			illustration="empty-notifications"
			headingLevel={2}
			title={folder === 'requests' ? 'No requests' : 'No messages yet'}
			text={folder === 'requests'
				? 'When someone new messages you, it waits here until you accept.'
				: 'Open someone’s profile and tap Message to start a chat.'}
		/>
	{:else}
		<ul class="rows">
			{#each items as c (c.id)}
				<li>
					<a
						class="row"
						href="/messages/{c.id}{qs}"
						aria-current={c.id === activeId ? 'page' : undefined}
						data-sveltekit-noscroll
					>
						{#if c.group}
							<span class="group-avatar" aria-hidden="true">
								<Users size={22} strokeWidth={1.5} />
							</span>
						{:else}
							<Avatar name={c.name} size={48} decorative />
						{/if}
						<span class="main">
							<span class="top">
								<span class="name">{c.name}</span>
								{#if c.group}<span class="visually-hidden">(group)</span>{/if}
								{#if c.trusted}<ShieldCheck
										size={14}
										strokeWidth={1.5}
										aria-label="Trusted colleague"
									/>{/if}
								{#if c.muted}<BellOff size={14} strokeWidth={1.5} aria-label="Muted" />{/if}
								<span class="when"><RelativeTime at={c.at} /></span>
							</span>
							<span class="bottom">
								<span class="preview" class:unread={c.unread > 0}>
									{#if c.waitingOnThem}Waiting to accept{:else}{c.previewMine && c.preview
											? 'You: '
											: ''}{c.preview ?? ''}{/if}
								</span>
								{#if c.unread > 0}<span class="badge">
										{c.unread > 99 ? '99+' : c.unread}<span class="visually-hidden"> unread</span>
									</span>{/if}
							</span>
						</span>
					</a>
				</li>
			{/each}
		</ul>
		<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
	{/if}
</section>

<style>
	.head {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		justify-content: space-between;
	}

	.group-avatar {
		display: grid;
		flex: none;
		place-items: center;
		width: 48px;
		height: 48px;
		border-radius: 50%;
		background: var(--hover);
	}

	.inbox {
		display: grid;
		align-content: start;
		gap: var(--space-3);
		min-width: 0;
	}

	.title {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	.rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-1);
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 64px;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-card);
		color: var(--paper);
		text-decoration: none;
	}

	.row:hover {
		background: var(--hover);
	}

	.row:active {
		background: var(--pressed);
	}

	.row[aria-current='page'] {
		background: var(--selected);
	}

	.row:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.main {
		display: grid;
		gap: 2px;
		min-width: 0;
		flex: 1;
	}

	.top,
	.bottom {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
	}

	.name {
		font-weight: 600;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.when {
		margin-left: auto;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.preview {
		color: var(--muted);
		font-size: var(--text-caption);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		flex: 1;
	}

	.preview.unread {
		color: var(--paper);
		font-weight: 600;
	}

	.badge {
		min-width: 20px;
		height: 20px;
		padding: 0 6px;
		display: grid;
		place-items: center;
		border-radius: var(--radius-full);
		background: var(--terracotta);
		color: var(--on-terracotta);
		font-size: 11px;
		font-weight: 700;
	}

	.error {
		color: var(--terracotta-text);
		margin: 0;
	}
</style>
