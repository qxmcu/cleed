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
		padding-top: var(--space-4);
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
	}

	@media (width >= 1024px) {
		.messages {
			grid-template-columns: minmax(280px, 360px) minmax(0, 1fr);
			gap: var(--space-5);
		}

		.list,
		.in-chat .list {
			display: block;
		}

		.pane {
			display: block;
		}
	}
</style>
