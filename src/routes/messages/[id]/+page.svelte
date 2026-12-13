<script lang="ts">
	import ChatView from '#lib/components/dm/ChatView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.chat.conversation.other.name} · Messages · cleed.</title></svelte:head>

{#key data.chat.conversation.id}
	<ChatView initial={data.chat} reasons={data.reasons} />
{/key}
