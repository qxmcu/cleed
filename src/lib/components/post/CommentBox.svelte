<!--
  Comment box (build-spec › Post page, item 8): Markdown, Ctrl/Cmd+Enter to post. Used for
  new comments, replies (parentId) and edits (editId + initial source).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import TextField from '../TextField.svelte';
	import Button from '../Button.svelte';
	import ContentAckDialog from '../ContentAckDialog.svelte';
	import { api } from '#lib/client/api.ts';

	type Props = {
		postId: string;
		parentId?: string;
		editId?: string;
		initial?: string;
		label: string;
		placeholder?: string;
		onposted: () => void;
		oncancel?: () => void;
	};
	let {
		postId,
		parentId,
		editId,
		initial = '',
		label,
		placeholder,
		onposted,
		oncancel
	}: Props = $props();

	const MAX = 10_000;
	let body = $state(untrack(() => initial));
	let busy = $state(false);
	let error = $state<string | undefined>();
	let ackOpen = $state(false);
	let contentAck = false;
	let nudge = $state('');
	let checked = '';

	async function submit(e?: Event) {
		e?.preventDefault();
		if (busy) return;
		if (!body.trim()) {
			error = 'Write something first.';
			return;
		}
		busy = true;
		error = undefined;
		const submission = body;
		if (submission !== checked) {
			const check = await api<{ suggest: boolean }>('/moderation/suggest', {
				body: { kind: 'tone', text: submission }
			});
			if (body !== submission) {
				busy = false;
				return;
			}
			checked = submission;
			if (check.ok && check.data.suggest) {
				nudge = submission;
				busy = false;
				return;
			}
		}
		nudge = '';
		const res = editId
			? await api(`/comments/${editId}`, { method: 'PATCH', body: { body } })
			: await api(`/posts/${postId}/comments`, { body: { body, parentId, contentAck } });
		busy = false;
		if (!res.ok && res.status === 428) {
			ackOpen = true; // first post or comment ever: Legal checkpoint 7
			return;
		}
		if (!res.ok) {
			error = res.message;
			return;
		}
		body = '';
		onposted();
	}

	// Ctrl/Cmd+Enter posts from inside the textarea (the button posts too).
	function shortcut(node: HTMLElement) {
		const onkey = (e: KeyboardEvent) => {
			if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(e);
		};
		node.addEventListener('keydown', onkey);
		return { destroy: () => node.removeEventListener('keydown', onkey) };
	}
</script>

<form class="box" onsubmit={submit} use:shortcut>
	<TextField
		{label}
		hideLabel
		kind="multiline"
		rows={3}
		maxlength={MAX}
		{placeholder}
		bind:value={body}
		{error}
	/>
	{#if nudge && nudge === body}
		<p role="status">This reads as personal, post anyway?</p>
		<div class="row">
			<Button
				variant="ghost"
				onclick={() => {
					nudge = '';
					checked = '';
				}}
			>
				Edit
			</Button>
			<Button type="submit" variant="primary" loading={busy} needsNetwork>Post anyway</Button>
		</div>
	{:else}
		<div class="row">
			<span class="hint">Markdown works. Ctrl+Enter to post.</span>
			{#if oncancel}<Button variant="ghost" size="sm" onclick={oncancel}>Cancel</Button>{/if}
			<Button type="submit" variant="primary" size="sm" loading={busy} needsNetwork>
				{editId ? 'Save comment' : parentId ? 'Post reply' : 'Post comment'}
			</Button>
		</div>
	{/if}
</form>

<ContentAckDialog
	bind:open={ackOpen}
	onaccept={() => {
		contentAck = true;
		void submit();
	}}
/>

<style>
	.box {
		display: grid;
		gap: var(--space-2);
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
	}

	.hint {
		flex: 1;
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
