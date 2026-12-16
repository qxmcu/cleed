<!--
  Messages frame. Phones: the list at /messages, one chat at /messages/<id>. 1024 px and wider:
  the list beside the open chat. Before the first message, the DM checkpoint replaces both.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { page } from '$app/state';
	import Inbox from '#lib/components/dm/Inbox.svelte';
	import DmTerms from '#lib/components/dm/DmTerms.svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps & { children: Snippet } = $props();
	const activeId = $derived((page.params as { id?: string }).id ?? null);
	const inChat = $derived(page.url.pathname !== '/messages');
</script>

{#if !data.termsAccepted}
	<DmTerms teen={data.teen} />
{:else}
	<div class="messages" class:in-chat={inChat}>
		<div class="list">
			<Inbox
				folder={data.folder}
				list={data.list}
				counts={data.counts}
				error={data.listError}
				{activeId}
			/>
		</div>
		<div class="pane">{@render children()}</div>
	</div>
{/if}

<style>
	.messages {
		display: grid;
		min-width: 0;
	}

	.pane {
		display: none;
		min-width: 0;
	}

	.in-chat .list {
		display: none;
	}

	.in-chat .pane {
		display: block;
		height: 100%;
		min-height: 0;
	}

	/*
	  An open chat fills what the viewport has left under the top bar and any banner, so the
	  composer stays in view; the page itself doesn't scroll.
	*/
	:global(.body:has(> #main > .messages.in-chat)) {
		padding-bottom: calc(var(--bottombar-height) + var(--space-2) + env(safe-area-inset-bottom));
	}

	:global(#main:has(> .messages.in-chat)) {
		display: flex;
		flex-direction: column;
		height: calc(
			100dvh - var(--topbar-height) - var(--bottombar-height) - var(--space-4) - var(--space-2) -
				env(safe-area-inset-bottom)
		);
		min-height: 360px;
	}

	.in-chat {
		flex: 1 1 0;
		min-height: 0;
	}

	/* No bottom bar from 768 px. */
	@media (width >= 768px) {
		:global(.body:has(> #main > .messages.in-chat)) {
			padding-bottom: var(--space-5);
		}

		:global(#main:has(> .messages.in-chat)) {
			height: calc(100dvh - var(--topbar-height) - 2 * var(--space-5));
		}
	}

	/* Wide screens: the list beside the open chat, inside one hairline frame. */
	@media (width >= 1024px) {
		:global(.body:has(> #main > .messages)) {
			padding-bottom: var(--space-5);
		}

		:global(#main:has(> .messages)),
		:global(#main:has(> .messages.in-chat)) {
			display: flex;
			flex-direction: column;
			height: calc(100dvh - var(--topbar-height) - 2 * var(--space-5));
			min-height: 460px;
		}

		.messages {
			flex: 1 1 0;
			grid-template-columns: 300px minmax(0, 1fr);
			min-height: 0;
			overflow: hidden;
			border: 1px solid var(--rule);
			border-radius: var(--radius-card);
		}

		.list,
		.in-chat .list {
			display: block;
			min-height: 0;
			overflow-y: auto;
			border-right: 1px solid var(--rule);
		}

		.pane {
			display: block;
			min-height: 0;
		}
	}
</style>
