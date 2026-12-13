<!--
  Bell dropdown (build-spec › Notifications): latest 10, "Mark all as read", "See all".
  Loads when opened; Escape or a click outside closes it and returns focus to the bell.
-->
<script lang="ts">
	import { api } from '#lib/client/api.ts';
	import { markRead } from '#lib/client/notifications.ts';
	import NotificationRow from '../notify/NotificationRow.svelte';
	import Skeleton from '../Skeleton.svelte';
	import type { NotificationItem } from '#lib/shared/view-types.ts';

	type Props = { open?: boolean; onclose: () => void };
	let { open = false, onclose }: Props = $props();

	let items = $state<NotificationItem[] | null>(null);
	let error = $state<string | null>(null);
	let panel = $state<HTMLElement>();

	$effect(() => {
		if (!open) return;
		items = null;
		error = null;
		void api<{ items: NotificationItem[] }>('/notifications?limit=10').then((res) => {
			if (res.ok) items = res.data.items;
			else error = res.message;
		});
		const onDoc = (e: MouseEvent) => {
			if (panel && !panel.parentElement?.contains(e.target as Node)) onclose();
		};
		const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onclose();
		document.addEventListener('click', onDoc);
		document.addEventListener('keydown', onKey);
		return () => {
			document.removeEventListener('click', onDoc);
			document.removeEventListener('keydown', onKey);
		};
	});

	async function readAll() {
		if (await markRead('all')) items = items?.map((n) => ({ ...n, read: true })) ?? null;
	}
</script>

{#if open}
	<div class="panel" bind:this={panel} role="region" aria-label="Notifications">
		<header>
			<h2>Notifications</h2>
			{#if items?.some((n) => !n.read)}
				<button type="button" class="link" onclick={readAll}>Mark all as read</button>
			{/if}
		</header>
		{#if error}
			<p class="muted" role="alert">{error}</p>
		{:else if items === null}
			<Skeleton variant="row" label="Loading notifications" />
			<Skeleton variant="row" label="Loading notifications" />
		{:else if items.length === 0}
			<p class="muted">Nothing yet. Post a build to get feedback.</p>
		{:else}
			<ul>
				{#each items as n (n.id)}
					<NotificationRow
						item={n}
						onopen={(x) => {
							if (!x.read) void markRead([x.id]);
							onclose();
						}}
					/>
				{/each}
			</ul>
		{/if}
		<a class="all" href="/notifications" onclick={onclose}>See all</a>
	</div>
{/if}

<style>
	.panel {
		position: absolute;
		top: calc(100% + var(--space-2));
		right: 0;
		z-index: var(--z-menu);
		width: min(380px, calc(100vw - 2 * var(--space-4)));
		max-height: min(70vh, 560px);
		overflow-y: auto;
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--raised);
		color: var(--paper);
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
		font-family: var(--font-heading);
	}

	ul {
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-1);
	}

	.muted {
		margin: 0;
		padding: var(--space-3);
		color: var(--muted);
	}

	.link,
	.all {
		min-height: var(--tap);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--terracotta-text);
		font: inherit;
		font-size: var(--text-secondary);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		text-decoration: none;
	}

	.link:hover,
	.all:hover {
		background: var(--hover);
	}

	.link:active,
	.all:active {
		background: var(--pressed);
	}

	.link:focus-visible,
	.all:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
