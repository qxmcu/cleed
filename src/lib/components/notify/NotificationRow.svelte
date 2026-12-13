<!--
  One notification: icon, text, time, unread dot, link. Optional overflow menu to mark it read
  or turn that type off for the bell (the phone stand-in for swipe-left).
-->
<script lang="ts">
	import {
		ArrowBigUp,
		AtSign,
		Bell,
		Ellipsis,
		Hammer,
		MessageSquare,
		MessageSquareText,
		ShieldCheck,
		ThumbsUp,
		UserPlus
	} from '@lucide/svelte';
	import Menu, { type MenuItem } from '../Menu.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import type { NotificationItem } from '#lib/shared/view-types.ts';

	type Props = {
		item: NotificationItem;
		canTurnOff?: boolean;
		onopen: (n: NotificationItem) => void;
		onaction?: (n: NotificationItem, action: 'read' | 'off') => void;
	};
	let { item, canTurnOff = false, onopen, onaction }: Props = $props();

	const ICONS = {
		upvote: ArrowBigUp,
		follow: UserPlus,
		reply: MessageSquare,
		mention: AtSign,
		feedback: MessageSquareText,
		helpful: ThumbsUp,
		new_build: Hammer,
		mod_action: ShieldCheck
	} as Record<string, typeof Bell>;
	const Icon = $derived(ICONS[item.type] ?? Bell);
	const menu = $derived<MenuItem[]>([
		...(item.read ? [] : [{ id: 'read', label: 'Mark as read' }]),
		...(canTurnOff ? [{ id: 'off', label: 'Turn off these in the bell' }] : [])
	]);
</script>

<li class="row" class:unread={!item.read}>
	<a href={item.url} onclick={() => onopen(item)}>
		<span class="icon"><Icon size={20} strokeWidth={1.5} aria-hidden="true" /></span>
		<span class="text">
			{item.text}
			<span class="time"><RelativeTime at={item.createdAt} /></span>
		</span>
		{#if !item.read}<span class="dot" aria-label="Unread"></span>{/if}
	</a>
	{#if onaction && menu.length}
		<Menu
			label="Notification actions"
			items={menu}
			onselect={(id) => onaction(item, id as 'read' | 'off')}
		>
			{#snippet trigger()}<Ellipsis size={20} strokeWidth={1.5} />{/snippet}
		</Menu>
	{/if}
</li>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		list-style: none;
		border-radius: var(--radius-card);
	}

	.row.unread {
		background: var(--surface);
	}

	a {
		flex: 1;
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		color: inherit;
		text-decoration: none;
		min-width: 0;
	}

	a:hover {
		background: var(--hover);
	}

	a:active {
		background: var(--pressed);
	}

	a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.icon {
		display: inline-grid;
		place-items: center;
		color: var(--muted);
	}

	.text {
		flex: 1;
		display: grid;
		gap: var(--space-1);
		overflow-wrap: anywhere;
	}

	.time {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--terracotta);
		flex: none;
	}
</style>
