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
	import { compressImage } from '#lib/client/compress.ts';
	import GifPicker, { type PickedGif } from '../GifPicker.svelte';

	type Props = {
		postId: string;
		parentId?: string;
		editId?: string;
		initial?: string;
		label: string;
		placeholder?: string;
		onposted: () => void;
		oncancel?: () => void;
		/** Photo and GIF buttons, shown while uploads are switched on. */
		uploads?: boolean;
		/** GIPHY search is on: the GIF button shows even without uploads. */
		giphy?: boolean;
	};
	let {
		postId,
		parentId,
		editId,
		initial = '',
		label,
		placeholder,
		onposted,
		oncancel,
		uploads = false,
		giphy = false
	}: Props = $props();

	// One photo or GIF per comment.
	let media = $state<{ key: string; preview: string | null; gif: boolean } | null>(null);
	let mediaAlt = $state('');
	let gifOpen = $state(false);
	let attaching = $state(false);
	async function pickPhoto(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!file) return;
		attaching = true;
		error = undefined;
		const blob = await compressImage(file).catch(() => null);
		if (!blob) {
			attaching = false;
			error = 'That image is over 200 KB after compression. Try a smaller one.';
			return;
		}
		const res = await api<{ key: string }>('/upload', {
			raw: blob,
			headers: { 'content-type': blob.type }
		});
		attaching = false;
		if (!res.ok) return void (error = res.message);
		media = { key: res.data.key, preview: URL.createObjectURL(blob), gif: false };
		mediaAlt = '';
	}
	function pickGif(g: PickedGif) {
		media = { key: g.key, preview: g.url, gif: true };
		mediaAlt = g.title;
	}

	const MAX = 10_000;
	let body = $state(untrack(() => initial));
	let busy = $state(false);
	let error = $state<string | undefined>();
	let ackOpen = $state(false);
	let contentAck = false;
	let nudge = $state('');
	let checked = '';
	// A new top-level comment box stays one line until it is used; replies and edits open full.
	let focused = $state(false);
	const open = $derived(!!parentId || !!editId || focused || !!body || !!media || !!nudge);

	async function submit(e?: Event) {
		e?.preventDefault();
		if (busy) return;
		if (!body.trim() && !media) {
			error = 'Write something first.';
			return;
		}
		if (media && !media.gif && !mediaAlt.trim()) {
			error = 'Describe the photo for people using screen readers.';
			return;
		}
		busy = true;
		error = undefined;
		const submission = body;
		if (submission.trim() && submission !== checked) {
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
			: await api(`/posts/${postId}/comments`, {
					body: {
						body,
						parentId,
						contentAck,
						media: media ? { key: media.key, alt: mediaAlt.trim() } : undefined
					}
				});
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
		media = null;
		mediaAlt = '';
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

<form
	class="box"
	class:open
	onsubmit={submit}
	use:shortcut
	onfocusin={() => (focused = true)}
	onfocusout={(e) => {
		if (!e.currentTarget.contains(e.relatedTarget as Node | null)) focused = false;
	}}
>
	<TextField
		{label}
		hideLabel
		kind="multiline"
		rows={open ? 4 : 1}
		maxlength={MAX}
		{placeholder}
		bind:value={body}
		{error}
	/>
	{#if nudge && nudge === body}
		<div class="nudge">
			<p role="status">This reads as personal, post anyway?</p>
			<div class="row">
				<Button
					variant="secondary"
					size="sm"
					onclick={() => {
						nudge = '';
						checked = '';
					}}
				>
					Edit
				</Button>
				<Button type="submit" variant="ghost" size="sm" loading={busy} needsNetwork>
					Post anyway
				</Button>
			</div>
		</div>
	{:else if open}
		{#if media}
			<div class="attached">
				{#if media.preview}<img src={media.preview} alt="" width="96" height="96" />{/if}
				{#if !media.gif}
					<TextField
						label="Describe the photo"
						hint="Alt text helps people using screen readers. Required."
						bind:value={mediaAlt}
						maxlength={250}
						required
					/>
				{/if}
				<Button variant="ghost" size="sm" onclick={() => (media = null)}>Remove</Button>
			</div>
		{/if}
		<div class="row">
			{#if giphy && !uploads && !editId}
				<Button variant="ghost" size="sm" onclick={() => (gifOpen = true)}>GIF</Button>
			{/if}
			{#if uploads && !editId}
				<label class="attach">
					<input
						type="file"
						accept="image/png,image/jpeg,image/webp"
						onchange={pickPhoto}
						disabled={attaching}
					/>
					<span>{attaching ? 'Adding…' : 'Photo'}</span>
				</label>
				<Button variant="ghost" size="sm" onclick={() => (gifOpen = true)}>GIF</Button>
			{/if}
			<span class="hint">Markdown works. Ctrl+Enter to post.</span>
			{#if oncancel}<Button variant="ghost" size="sm" onclick={oncancel}>Cancel</Button>{/if}
			<Button type="submit" variant="primary" size="sm" loading={busy} needsNetwork>
				{editId ? 'Save comment' : parentId ? 'Post reply' : 'Post comment'}
			</Button>
		</div>
	{/if}
</form>

{#if uploads || giphy}<GifPicker
		bind:open={gifOpen}
		allowUpload={uploads}
		library={uploads}
		{giphy}
		onpick={pickGif}
	/>{/if}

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

	.box:not(.open) :global(textarea) {
		min-height: 44px;
		resize: none;
	}

	.box:not(.open) :global(.below) {
		display: none;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.nudge {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-size: var(--text-secondary);
	}

	.nudge p {
		margin: 0;
	}

	.attached {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--space-2);
	}

	.attached img {
		width: 96px;
		height: 96px;
		object-fit: cover;
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.attach {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font-size: var(--text-caption);
		cursor: pointer;
	}

	.attach:hover {
		background: var(--hover);
		color: var(--text);
	}

	.attach:focus-within {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.attach input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}

	.hint {
		flex: 1;
		min-width: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
