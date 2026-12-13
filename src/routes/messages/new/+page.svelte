<!-- The first message to someone. Without a Trusted colleague it is a request they accept first. -->
<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { api } from '#lib/client/api.ts';
	import { DM_TEXT_MAX } from '#lib/shared/dm.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let text = $state('');
	let error = $state<string | undefined>();
	let sending = $state(false);

	async function send() {
		if (!text.trim()) {
			error = 'Write a message first.';
			return;
		}
		sending = true;
		error = undefined;
		const res = await api<{ id: string }>('/dm', { body: { to: data.to.handle, text } });
		sending = false;
		if (!res.ok) {
			error = res.message;
			return;
		}
		await invalidate('dm:inbox');
		await goto(`/messages/${res.data.id}`, { replaceState: true });
	}
</script>

<svelte:head><title>Message {data.to.name} · cleed.</title></svelte:head>

<section class="new" aria-labelledby="new-h">
	<h2 id="new-h">Message {data.to.name}</h2>
	{#if !data.allowed}
		<p class="muted">You can’t message @{data.to.handle}.</p>
	{:else}
		<p class="muted">
			{#if data.direct}
				You’re Trusted colleagues, so this goes straight to their chats.
			{:else}
				This is a message request. {data.to.name} sees it and chooses to accept or decline. You can send
				more once they accept. Say who you are and why you’re writing.
			{/if}
		</p>
		<form onsubmit={(e) => (e.preventDefault(), send())}>
			<TextField
				label="Your message"
				kind="multiline"
				rows={4}
				maxlength={DM_TEXT_MAX}
				bind:value={text}
				{error}
				hint={data.teen === 'teen' ? 'Links are off in teen chats.' : undefined}
			/>
			<div>
				<Button type="submit" variant="primary" loading={sending}>
					{data.direct ? 'Send' : 'Send request'}
				</Button>
			</div>
		</form>
	{/if}
</section>

<style>
	.new {
		display: grid;
		gap: var(--space-3);
		max-width: var(--max-form);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	form {
		display: grid;
		gap: var(--space-3);
	}

	.muted {
		color: var(--muted);
		margin: 0;
	}
</style>
