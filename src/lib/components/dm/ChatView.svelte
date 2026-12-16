<!--
  One chat. Optimistic sending (a pending bubble straight away, then a clear "Not sent · Retry"
  state), no layout jumps (fixed typing row, images keep their box, the composer grows up to 5
  lines), stays scrolled to the bottom unless you scroll up, and reconnects quietly. States:
  request waiting on me (Accept / Decline / Block / Report, nothing else from them), waiting on
  them, active, closed or blocked, and the teen safety notice and Trusted colleague banner.
-->
<script lang="ts">
	import TapGif from '#lib/components/TapGif.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { goto, invalidate } from '$app/navigation';
	import {
		ArrowLeft,
		ShieldCheck,
		MoreHorizontal,
		SendHorizontal,
		Reply,
		X,
		ImagePlus,
		TriangleAlert,
		Check,
		CheckCheck,
		Users
	} from '@lucide/svelte';
	import Avatar from '../Avatar.svelte';
	import Button from '../Button.svelte';
	import Menu from '../Menu.svelte';
	import Dialog from '../Dialog.svelte';
	import ReportDialog from '../ReportDialog.svelte';
	import TextField from '../TextField.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import GifPicker, { type PickedGif } from '../GifPicker.svelte';
	import GroupInfo from './GroupInfo.svelte';
	import DmPhoto from './DmPhoto.svelte';
	import { api } from '#lib/client/api.ts';
	import { compressImage } from '#lib/client/compress.ts';
	import { toast } from '../toast.svelte.ts';
	import { Chat } from '#lib/client/dm.svelte.ts';
	import { DM_REACTIONS, DM_TEXT_MAX, MIXED_SAFETY_BANNER, URL_PATTERN } from '#lib/shared/dm.ts';
	import type { ConversationView, DmMessage } from '#lib/server/dm/service.ts';

	type Props = {
		initial: { conversation: ConversationView; messages: DmMessage[]; olderCursor: number | null };
		reasons: { value: string; label: string }[];
	};
	let { initial, reasons }: Props = $props();

	// svelte-ignore state_referenced_locally
	const chat = new Chat(initial);
	const c = $derived(chat.conversation);
	const other = $derived(c.other);
	const group = $derived(c.group);
	let infoOpen = $state(false);

	let scroller = $state<HTMLDivElement>();
	let atBottom = true;
	let text = $state('');
	let input = $state<HTMLTextAreaElement>();
	let replyTo = $state<DmMessage | null>(null);
	let editing = $state<DmMessage | null>(null);
	let reportOpen = $state(false);
	let reportIds = $state<string[]>([]);
	let blockOpen = $state(false);
	let clearOpen = $state(false);
	let photo = $state<{ sha: string; preview: string } | null>(null);
	let photoAlt = $state('');
	let photoOpen = $state(false);
	let gifOpen = $state(false);
	async function sendGif(g: PickedGif) {
		const res = await chat.sendGif(g.key);
		if (!res.ok) toast('error', res.message);
	}
	let busy = $state(false);

	onMount(() => {
		chat.start();
		scrollToBottom();
		return () => chat.stop();
	});

	function nearBottom() {
		if (!scroller) return true;
		return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
	}
	function onScroll() {
		atBottom = nearBottom();
		if (scroller && scroller.scrollTop < 120 && chat.olderCursor && !chat.loadingOlder)
			void older();
	}
	function scrollToBottom() {
		if (scroller) scroller.scrollTop = scroller.scrollHeight;
	}

	// New messages or a pending bubble: stay pinned to the bottom unless the reader scrolled up.
	$effect(() => {
		void chat.messages.length;
		void chat.pending.length;
		void chat.typing;
		const pinned = untrack(() => atBottom);
		if (pinned) void tick().then(scrollToBottom);
	});

	// Phone keyboard: the visual viewport shrinks; keep the last message in view.
	onMount(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const keep = () => {
			if (atBottom) scrollToBottom();
		};
		vv.addEventListener('resize', keep);
		return () => vv.removeEventListener('resize', keep);
	});

	async function older() {
		if (!scroller) return;
		// Keep the reader's place when older messages load above.
		const before = scroller.scrollHeight - scroller.scrollTop;
		await chat.loadOlder();
		await tick();
		scroller.scrollTop = scroller.scrollHeight - before;
	}

	async function submit() {
		const value = text.trim();
		if (!value) return;
		if (editing) {
			const target = editing;
			const res = await chat.edit(target.id, value);
			if (!res.ok) return toast('error', res.message);
			editing = null;
			text = '';
			return;
		}
		const reply = replyTo
			? { id: replyTo.id, text: replyTo.text, senderId: replyTo.senderId }
			: null;
		text = '';
		replyTo = null;
		atBottom = true;
		input?.focus();
		await chat.send(value, reply);
	}

	function onKey(e: KeyboardEvent) {
		if (
			e.key === 'Enter' &&
			!e.shiftKey &&
			!e.isComposing &&
			window.matchMedia('(hover: hover)').matches
		) {
			e.preventDefault();
			void submit();
		} else if (e.key === 'Escape' && (editing || replyTo)) {
			editing = null;
			replyTo = null;
			text = '';
		}
	}

	function onInput() {
		chat.sendTyping();
		autosize();
	}
	function autosize() {
		if (!input) return;
		input.style.height = 'auto';
		input.style.height = `${Math.min(input.scrollHeight, 5 * 24 + 16)}px`;
	}

	async function answer(kind: 'accept' | 'decline') {
		busy = true;
		const res = await api(`/${group ? 'groups' : 'dm'}/${c.id}/${kind}`, { method: 'POST' });
		busy = false;
		if (!res.ok) return toast('error', res.message);
		await invalidate('dm:inbox');
		if (kind === 'decline') {
			toast('success', group ? 'Invitation declined' : 'Request declined');
			await goto('/messages?folder=requests');
		} else await chat.refresh();
	}

	async function block() {
		const res = await api(`/block/${other.id}`, { method: 'POST' });
		blockOpen = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', `${other.name} is blocked`);
		await chat.refresh();
		await invalidate('dm:inbox');
	}

	async function clearForMe() {
		const res = await api(`/dm/${c.id}/clear`, { method: 'POST' });
		clearOpen = false;
		if (!res.ok) return toast('error', res.message);
		await invalidate('dm:inbox');
		await goto('/messages');
	}

	async function toggleMute() {
		const res = await api(`/dm/${c.id}/mute`, { body: { muted: !c.muted } });
		if (!res.ok) return toast('error', res.message);
		await chat.refresh();
		toast('success', c.muted ? 'Notifications on' : 'Muted');
		await invalidate('dm:inbox');
	}

	function onHeaderMenu(id: string) {
		if (id === 'mute') void toggleMute();
		else if (id === 'report') {
			reportIds = [];
			reportOpen = true;
		} else if (id === 'block') blockOpen = true;
		else if (id === 'info') infoOpen = true;
		else if (id === 'clear') clearOpen = true;
	}

	async function onMessageMenu(m: DmMessage, id: string) {
		if (id.startsWith('react:')) {
			const emoji = id.slice(6);
			const mine = m.reactions.find((r) => r.mine)?.emoji;
			await chat.react(m.id, mine === emoji ? null : emoji);
		} else if (id === 'reply') {
			replyTo = m;
			editing = null;
			input?.focus();
		} else if (id === 'edit') {
			editing = m;
			replyTo = null;
			text = m.text ?? '';
			await tick();
			autosize();
			input?.focus();
		} else if (id === 'delete-me' || id === 'delete-all') {
			const res = await chat.remove(m.id, id === 'delete-me' ? 'me' : 'all');
			if (!res.ok) toast('error', res.message);
		} else if (id === 'report') {
			reportIds = [m.id];
			reportOpen = true;
		}
	}

	function messageItems(m: DmMessage) {
		const canAct = c.state === 'active' && !c.closed && !c.blocked && !m.deleted;
		return [
			...(canAct ? DM_REACTIONS.map((e) => ({ id: `react:${e}`, label: `${e} React` })) : []),
			...(canAct ? [{ id: 'reply', label: 'Reply', separatorBefore: true }] : []),
			...(m.editable && canAct ? [{ id: 'edit', label: 'Edit' }] : []),
			{ id: 'delete-me', label: 'Delete for me' },
			...(m.mine && !m.deleted
				? [
						{
							id: 'delete-all',
							label: group ? 'Delete for everyone' : 'Delete for both',
							danger: true
						}
					]
				: []),
			...(!m.mine && !m.deleted ? [{ id: 'report', label: 'Report', danger: true }] : [])
		];
	}

	async function report(r: { reason: string; note: string }) {
		const res = await api(`/dm/${c.id}/report`, {
			body: { reason: r.reason, note: r.note, messageIds: reportIds }
		});
		if (!res.ok) throw new Error(res.message);
	}

	async function pickPhoto(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!file) return;
		const blob = await compressImage(file).catch(() => null);
		if (!blob)
			return toast('error', 'That image is over 200 KB after compression. Try a smaller one.');
		const res = await api<{ key: string }>('/upload?purpose=dm', {
			raw: blob,
			headers: { 'content-type': blob.type }
		});
		if (!res.ok) return toast('error', res.message);
		photo = { sha: res.data.key, preview: URL.createObjectURL(blob) };
		photoAlt = '';
		photoOpen = true;
	}
	async function sendPhoto() {
		if (!photo || !photoAlt.trim()) return;
		const res = await chat.sendImage(photo.sha, photoAlt.trim());
		if (!res.ok) return toast('error', res.message);
		URL.revokeObjectURL(photo.preview);
		photo = null;
		photoOpen = false;
	}

	/** Text with links made clickable, except where links only show as safe previews. */
	function parts(value: string): { text: string; href?: string }[] {
		if (!c.allows.links || c.allows.linkPreviewOnly) return [{ text: value }];
		const out: { text: string; href?: string }[] = [];
		const re = new RegExp(URL_PATTERN.source, 'gi');
		let last = 0;
		for (const m of value.matchAll(re)) {
			if (m.index > last) out.push({ text: value.slice(last, m.index) });
			const raw = m[0].replace(/[).,!?]+$/, '');
			out.push({ text: raw, href: raw.startsWith('http') ? raw : `https://${raw}` });
			last = m.index + raw.length;
		}
		if (last < value.length) out.push({ text: value.slice(last) });
		return out;
	}

	const lastMine = $derived([...chat.messages].reverse().find((m) => m.mine && !m.deleted));
	const canSend = $derived(c.state === 'active' && !c.closed && !c.blocked);
	const headerItems = $derived([
		...(group && !c.waitingOnMe ? [{ id: 'info', label: 'Group info and members' }] : []),
		{ id: 'mute', label: c.muted ? 'Unmute' : 'Mute notifications' },
		{ id: 'report', label: 'Report conversation', danger: true, separatorBefore: true },
		...(c.blocked || group ? [] : [{ id: 'block', label: `Block ${other.name}`, danger: true }]),
		{ id: 'clear', label: 'Delete conversation for me', danger: true }
	]);
</script>

<section class="chat" aria-label="Chat with {other.name}">
	<header class="head">
		<a class="icon-btn back" href="/messages" aria-label="Back to messages">
			<ArrowLeft size={20} strokeWidth={1.5} aria-hidden="true" />
		</a>
		{#if group}
			<span class="group-icon" aria-hidden="true"><Users size={18} strokeWidth={1.5} /></span>
		{:else}
			<Avatar name={other.name} size={32} decorative />
		{/if}
		<div class="who">
			{#if group}
				<button
					type="button"
					class="name group-name"
					onclick={() => (infoOpen = true)}
					disabled={c.waitingOnMe}
				>
					{group.name}
				</button>
				<span class="members-line">
					{group.memberCount}
					{group.memberCount === 1 ? 'member' : 'members'}{#if group.community}
						· c/{group.community.slug}{/if}
				</span>
			{:else if other.handle}
				<a class="name" href="/@{other.handle}">{other.name}</a>
			{:else}
				<span class="name">{other.name}</span>
			{/if}
			{#if c.trusted}
				<span class="trusted">
					<ShieldCheck size={14} strokeWidth={1.5} aria-hidden="true" /> Trusted colleague
				</span>
			{/if}
		</div>
		<Menu
			label="Conversation options"
			items={headerItems}
			onselect={onHeaderMenu}
			triggerClass="icon-btn"
		>
			{#snippet trigger()}<MoreHorizontal
					size={20}
					strokeWidth={1.5}
					aria-hidden="true"
				/>{/snippet}
		</Menu>
	</header>

	{#if c.teen === 'mixed'}
		<p class="safety" role="note">
			<TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" />
			<span>{MIXED_SAFETY_BANNER} <a href="/help/trusted-colleague">How this works</a></span>
		</p>
	{/if}

	<div class="scroll" bind:this={scroller} onscroll={onScroll}>
		{#if chat.olderCursor}
			<div class="older">
				<Button size="sm" variant="ghost" loading={chat.loadingOlder} onclick={older}>
					Load earlier messages
				</Button>
			</div>
		{/if}
		<ol class="list" aria-label="Messages" aria-live="polite" aria-relevant="additions">
			{#each chat.messages as m (m.id)}
				{#if m.kind === 'system'}
					<li class="system"><p>{m.text}</p></li>
				{:else}
					<li class="msg" class:mine={m.mine}>
						{#if group && !m.mine && m.senderId}
							<span class="sender">{group.people[m.senderId]?.name ?? 'Former member'}</span>
						{/if}
						<div class="bubble-row">
							<div class="bubble" class:deleted={m.deleted}>
								{#if m.replyTo}
									<p class="quote">
										<Reply size={12} strokeWidth={1.5} aria-hidden="true" />
										<span>{m.replyTo.text ?? 'Message deleted'}</span>
									</p>
								{/if}
								{#if m.deleted}
									<p class="text"><em>Message deleted</em></p>
								{:else}
									{#if m.image}
										{#if m.image.url && /^[a-f0-9]{64}$/.test(m.image.sha)}
											{@const sha = m.image.sha}
											<DmPhoto
												src={m.image.url}
												alt={m.image.alt}
												gif={m.image.gif}
												refresh={() => chat.freshMediaUrl(sha)}
											/>
										{:else if m.image.url && m.image.gif}
											<TapGif
												class="dm-photo"
												src={m.image.url}
												alt={m.image.alt}
												width={240}
												height={240}
											/>
										{:else if m.image.url}
											<img
												class="dm-photo"
												src={m.image.url}
												alt={m.image.alt}
												width="240"
												height="240"
												loading="lazy"
											/>
										{:else}
											<p class="text photo-alt">Photo: {m.image.alt}</p>
										{/if}
									{:else if m.expired}
										<p class="text photo-alt">
											Photo expired{m.expired.alt ? `: ${m.expired.alt}` : ''}. Chat photos are kept
											for 30 days.
										</p>
									{/if}
									{#if m.text}
										<p class="text">
											{#each parts(m.text) as part, i (i)}{#if part.href}<a
														href={part.href}
														target="_blank"
														rel="nofollow noopener noreferrer ugc"
													>
														{part.text}
													</a>{:else}{part.text}{/if}{/each}
										</p>
									{/if}
									{#if m.link}
										<a
											class="card"
											href={m.link.url}
											target="_blank"
											rel="nofollow noopener noreferrer ugc"
										>
											<span class="card-site">{m.link.site ?? new URL(m.link.url).hostname}</span>
											{#if m.link.title}<span class="card-title">{m.link.title}</span>{/if}
										</a>
									{/if}
								{/if}
								<span class="meta">
									<RelativeTime at={m.createdAt} />{#if m.edited}<span> · edited</span>{/if}
								</span>
							</div>
							{#if !m.archived}<Menu
									label="Message options"
									items={messageItems(m)}
									onselect={(id) => onMessageMenu(m, id)}
									align={m.mine ? 'end' : 'start'}
									triggerClass="icon-btn msg-menu"
								>
									{#snippet trigger()}<MoreHorizontal
											size={16}
											strokeWidth={1.5}
											aria-hidden="true"
										/>{/snippet}
								</Menu>{/if}
						</div>
						{#if m.reactions.length}
							<ul class="reactions" aria-label="Reactions">
								{#each m.reactions as r (r.emoji)}
									<li class:mine={r.mine}>{r.emoji} {r.count}</li>
								{/each}
							</ul>
						{/if}
						{#if m.mine && m.id === lastMine?.id && c.theirReadSeq !== null}
							<p class="receipt">
								{#if c.theirReadSeq >= m.seq}<CheckCheck
										size={14}
										strokeWidth={1.5}
										aria-hidden="true"
									/> Seen{:else}<Check size={14} strokeWidth={1.5} aria-hidden="true" /> Sent{/if}
							</p>
						{/if}
					</li>
				{/if}
			{/each}
			{#each chat.pending as p (p.tempId)}
				<li class="msg mine pending" class:failed={p.status === 'failed'}>
					<div class="bubble-row">
						<div class="bubble">
							{#if p.replyTo}<p class="quote">
									<Reply size={12} strokeWidth={1.5} aria-hidden="true" /><span>
										{p.replyTo.text}
									</span>
								</p>{/if}
							<p class="text">{p.text}</p>
							<span class="meta">{p.status === 'sending' ? 'Sending…' : 'Not sent'}</span>
						</div>
					</div>
					{#if p.status === 'failed'}
						<p class="failed-row" role="alert">
							{p.error ?? 'Not sent.'}
							<button type="button" class="link-btn" onclick={() => chat.retry(p.tempId)}>
								Retry
							</button>
							<button type="button" class="link-btn" onclick={() => chat.discard(p.tempId)}>
								Delete
							</button>
						</p>
					{/if}
				</li>
			{/each}
		</ol>
	</div>

	<p class="typing" aria-live="polite">
		{chat.typing ? `${group ? 'Someone' : other.name} is typing…` : ''}
	</p>

	{#if c.blocked}
		<p class="notice">You can’t message each other. Blocking stops all messages both ways.</p>
	{:else if c.closed}
		<p class="notice">This conversation is closed. You can still read it.</p>
	{:else if c.waitingOnMe && group}
		<div class="request" role="region" aria-label="Group invitation">
			<p>
				You were invited to <strong>{group.name}</strong>. Join to read new messages and reply, or
				decline and it goes away.
			</p>
			<div class="actions">
				<Button variant="primary" loading={busy} onclick={() => answer('accept')}>
					Join group
				</Button>
				<Button onclick={() => answer('decline')}>Decline</Button>
			</div>
		</div>
	{:else if c.waitingOnMe}
		<div class="request" role="region" aria-label="Message request">
			<p>
				<strong>{other.name}</strong> wants to message you. They won’t know you’ve seen this unless you
				accept.
			</p>
			<div class="actions">
				<Button variant="primary" loading={busy} onclick={() => answer('accept')}>Accept</Button>
				<Button onclick={() => answer('decline')}>Decline</Button>
				<Button variant="ghost" onclick={() => (blockOpen = true)}>Block</Button>
				<Button
					variant="ghost"
					onclick={() => {
						reportIds = [];
						reportOpen = true;
					}}
				>
					Report
				</Button>
			</div>
		</div>
	{:else if c.declinedByMe}
		<div class="request" role="region" aria-label="Declined request">
			<p>You declined this request from <strong>{other.name}</strong>. Accept it to chat.</p>
			<div class="actions">
				<Button variant="primary" loading={busy} onclick={() => answer('accept')}>Accept</Button>
			</div>
		</div>
	{:else if c.waitingOnThem}
		<p class="notice">Request sent. You can send more once {other.name} accepts.</p>
	{:else if canSend}
		<form class="composer" onsubmit={(e) => (e.preventDefault(), submit())}>
			{#if replyTo || editing}
				<div class="context">
					<span>
						{editing ? 'Editing' : `Replying to ${replyTo?.mine ? 'yourself' : other.name}`}: {(
							editing ?? replyTo
						)?.text ?? ''}
					</span>
					<button
						type="button"
						class="icon-btn"
						aria-label={editing ? 'Cancel edit' : 'Cancel reply'}
						onclick={() => {
							if (editing) text = '';
							editing = null;
							replyTo = null;
						}}
					>
						<X size={16} strokeWidth={1.5} aria-hidden="true" />
					</button>
				</div>
			{/if}
			<div class="row">
				{#if c.allows.photos}
					<label class="icon-btn attach">
						<ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />
						<span class="visually-hidden">Add a photo</span>
						<input type="file" accept="image/png,image/jpeg,image/webp" onchange={pickPhoto} />
					</label>
				{/if}
				{#if c.allows.gifs}
					<button type="button" class="icon-btn gif-btn" onclick={() => (gifOpen = true)}>
						<span aria-hidden="true">GIF</span>
						<span class="visually-hidden">Add a GIF</span>
					</button>
				{/if}
				<label class="visually-hidden" for="dm-input">Message</label>
				<textarea
					id="dm-input"
					bind:this={input}
					bind:value={text}
					rows="1"
					maxlength={DM_TEXT_MAX}
					placeholder={c.allows.links ? 'Message' : 'Message (links are off in teen chats)'}
					onkeydown={onKey}
					oninput={onInput}
					enterkeyhint="send"></textarea>
				<button
					type="submit"
					class="icon-btn send"
					disabled={!text.trim()}
					aria-label={editing ? 'Save edit' : 'Send'}
				>
					<SendHorizontal size={20} strokeWidth={1.5} aria-hidden="true" />
				</button>
			</div>
		</form>
	{/if}
</section>

<ReportDialog
	bind:open={reportOpen}
	target={reportIds.length ? 'message' : 'conversation'}
	{reasons}
	onsubmit={report}
/>

<Dialog
	bind:open={blockOpen}
	title="Block {other.name}?"
	variant="danger"
	confirmLabel="Block"
	onconfirm={block}
>
	<p>They won’t be able to message you, and you won’t be able to message them. They aren’t told.</p>
</Dialog>

<Dialog
	bind:open={clearOpen}
	title="Delete this conversation for you?"
	variant="danger"
	confirmLabel="Delete"
	onconfirm={clearForMe}
>
	<p>
		It disappears from your Messages. {group
			? 'Other members still have'
			: `${other.name} still has`}
		their copy. Messages are deleted for good 30 days after you both delete them.
	</p>
</Dialog>

{#if group}
	<GroupInfo
		bind:open={infoOpen}
		id={c.id}
		{group}
		onchange={() => void chat.refresh()}
		onleave={async () => {
			await invalidate('dm:inbox');
			toast('success', 'You left the group');
			await goto('/messages');
		}}
	/>
{/if}

{#if c.allows.gifs}
	<GifPicker
		bind:open={gifOpen}
		allowUpload={c.allows.photos}
		purpose="dm"
		giphy={c.allows.giphy}
		library={c.allows.library}
		teenChat={c.teen !== 'none'}
		onpick={sendGif}
	/>
{/if}

<Dialog
	bind:open={photoOpen}
	title="Send a photo"
	variant="form"
	confirmLabel="Send"
	onconfirm={sendPhoto}
>
	{#if photo}<img class="photo-preview" src={photo.preview} alt="" width="240" height="240" />{/if}
	<TextField
		label="Describe the photo"
		hint="Alt text helps people using screen readers. Required."
		bind:value={photoAlt}
		maxlength={300}
		required
	/>
</Dialog>

<style>
	.chat {
		display: grid;
		grid-template-rows: auto auto minmax(0, 1fr) auto auto;
		height: 100%;
		min-width: 0;
	}

	.head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-width: 0;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}

	.who {
		display: grid;
		min-width: 0;
		flex: 1;
	}

	.name {
		color: var(--text);
		font-weight: 550;
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.group-icon {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius);
		background: var(--raised);
		color: var(--muted);
	}

	.group-name {
		padding: 0;
		border: 0;
		background: transparent;
		font: inherit;
		font-weight: 600;
		text-align: start;
		cursor: pointer;
	}

	.group-name:focus-visible {
		outline: var(--focus-ring);
	}

	.members-line,
	.sender {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.sender {
		display: block;
		margin: 0 0 2px var(--space-2);
	}

	.trusted {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--text);
		font-size: var(--text-caption);
	}

	.safety {
		display: flex;
		gap: var(--space-2);
		margin: var(--space-2) 0 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.scroll {
		overflow-y: auto;
		overscroll-behavior: contain;
		overflow-anchor: none;
		padding: var(--space-3) 0;
	}

	.older {
		display: grid;
		justify-items: center;
		padding-bottom: var(--space-2);
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.system p {
		margin: var(--space-2) auto;
		max-width: 34rem;
		padding: var(--space-1) var(--space-3);
		color: var(--muted);
		font-size: var(--text-caption);
		text-align: center;
	}

	.msg {
		display: grid;
		justify-items: start;
		gap: 2px;
	}

	.msg.mine {
		justify-items: end;
	}

	.bubble-row {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		max-width: min(85%, 34rem);
	}

	.mine .bubble-row {
		flex-direction: row-reverse;
	}

	.bubble {
		display: grid;
		gap: 4px;
		min-width: 0;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-size: var(--text-secondary);
	}

	.mine .bubble {
		border-color: transparent;
		background: var(--raised);
	}

	.pending .bubble {
		opacity: 0.7;
	}

	.failed .bubble {
		border-color: var(--danger-text);
		opacity: 1;
	}

	.text {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.deleted .text {
		color: var(--muted);
	}

	.quote {
		display: flex;
		gap: 4px;
		align-items: center;
		margin: 0;
		overflow: hidden;
		padding: 0 0 0 var(--space-2);
		border-left: 2px solid var(--rule-strong);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.quote span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	:global(.dm-photo) {
		display: block;
		width: 240px;
		max-width: 100%;
		height: auto;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--radius-input);
		background: var(--raised);
	}

	.photo-alt {
		color: var(--muted);
	}

	.photo-preview {
		display: block;
		width: 240px;
		max-width: 100%;
		height: auto;
		aspect-ratio: 1;
		object-fit: cover;
		margin-bottom: var(--space-3);
		border-radius: var(--radius-input);
	}

	.card {
		display: grid;
		gap: 2px;
		padding: var(--space-2);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-input);
		color: var(--text);
		text-decoration: none;
	}

	.card:hover {
		border-color: var(--muted);
	}

	.card-site {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.card-title {
		font-weight: 600;
	}

	.meta {
		color: var(--muted);
		font-size: 11px;
	}

	.reactions {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		gap: 4px;
	}

	.reactions li {
		padding: 0 6px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		background: var(--canvas);
		font-size: var(--text-caption);
	}

	.reactions li.mine {
		border-color: var(--rule-strong);
		background: var(--raised);
	}

	.receipt {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		margin: 0;
		color: var(--muted);
		font-size: 11px;
	}

	.failed-row {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		margin: 0;
		color: var(--accent-text);
		font-size: var(--text-caption);
	}

	.link-btn {
		min-height: var(--tap);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: inherit;
		font: inherit;
		font-weight: 600;
		text-decoration: underline;
		cursor: pointer;
	}

	.link-btn:hover {
		background: var(--hover);
	}

	.link-btn:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.typing {
		height: 20px;
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.notice {
		margin: 0;
		padding: var(--space-3);
		border-top: 1px solid var(--rule);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.request {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-size: var(--text-secondary);
	}

	.request p {
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.composer {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--rule);
	}

	.context {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding-left: var(--space-3);
		border-left: 2px solid var(--rule-strong);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.context span {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.row {
		display: flex;
		align-items: flex-end;
		gap: var(--space-2);
	}

	textarea {
		flex: 1;
		min-width: 0;
		min-height: var(--tap);
		max-height: 136px;
		padding: 9px var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
		font-size: 16px;
		line-height: 24px;
		resize: none;
	}

	textarea:focus {
		border-color: var(--accent-text);
		outline: none;
	}

	.icon-btn,
	:global(.icon-btn.msg-menu) {
		position: relative;
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		flex: none;
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}

	.icon-btn:hover {
		background: var(--hover);
	}

	.gif-btn {
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.icon-btn:active {
		background: var(--pressed);
	}

	.icon-btn:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.send {
		background: var(--primary);
		color: var(--on-primary);
	}

	.send:hover:not(:disabled) {
		background: var(--primary-hover);
	}

	.send:disabled {
		background: var(--raised);
		color: var(--muted);
		cursor: default;
	}

	.attach input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}

	@media (width >= 1024px) {
		.back {
			display: none;
		}

		.chat {
			padding: 0 var(--space-4);
		}
	}
</style>
