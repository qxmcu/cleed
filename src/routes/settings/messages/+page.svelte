<!--
  Settings › Messages: read receipts, and Trusted colleagues. Teens create single-use invite
  links (24 hours), see and remove their Trusted colleagues (silently), and can have their parent
  emailed the list. Adults see the teens who trust them (names only).
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { Copy, Share2, ShieldCheck } from '@lucide/svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import InviteQr from '#lib/components/dm/InviteQr.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { TRUSTED_MAX } from '#lib/shared/dm.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let receipts = $state(data.readReceipts);
	let invite = $state<{ url: string; expiresAt: number } | null>(null);
	let creating = $state(false);
	let removing = $state<{ id: string; name: string } | null>(null);
	let removeOpen = $state(false);

	async function saveReceipts(v: boolean) {
		const res = await api('/dm/settings', { method: 'PUT', body: { readReceipts: v } });
		if (!res.ok) {
			receipts = !v;
			toast('error', res.message);
		} else toast('success', 'Saved');
	}

	async function createInvite() {
		creating = true;
		const res = await api<{ url: string; expiresAt: number }>('/trusted/invites', {
			method: 'POST'
		});
		creating = false;
		if (!res.ok) return toast('error', res.message);
		invite = res.data;
	}

	async function copy() {
		if (!invite) return;
		try {
			await navigator.clipboard.writeText(invite.url);
			toast('success', 'Link copied');
		} catch {
			toast('error', 'Couldn’t copy. Select the link and copy it.');
		}
	}

	async function share() {
		if (!invite) return;
		if (navigator.share)
			await navigator
				.share({ title: 'Cleed Trusted colleague invite', url: invite.url })
				.catch(() => {});
		else await copy();
	}

	async function remove() {
		if (!removing) return;
		const res = await api(`/trusted/${removing.id}`, { method: 'DELETE' });
		removeOpen = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', `${removing.name} removed`);
		removing = null;
		await invalidateAll();
	}

	async function emailParent() {
		const res = await api('/trusted/email-parent', { method: 'POST' });
		if (!res.ok) return toast('error', res.message);
		toast('success', 'Sent to your parent');
	}
</script>

<svelte:head><title>Messages settings · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Messages</h2>
	<div class="card">
		<Toggle
			bind:checked={receipts}
			description="When off, people don’t see when you’ve read their messages, and you don’t see theirs."
			onchange={saveReceipts}
		>
			Read receipts
		</Toggle>
	</div>

	<div class="card" aria-labelledby="tc-h">
		<h3 id="tc-h">
			<ShieldCheck size={18} strokeWidth={1.5} aria-hidden="true" /> Trusted colleagues
		</h3>
		{#if data.teen}
			<p class="muted">
				A Trusted colleague can message you even if you don’t follow each other. If they’re an
				adult, your parent or guardian approves first. You can have up to {TRUSTED_MAX}, and remove
				anyone at any time without them being told.
				<a href="/help/trusted-colleague">How it works</a>
			</p>
			{#if invite}
				<div class="invite">
					<p class="label">Your invite link (works once, for 24 hours)</p>
					<input
						class="link"
						readonly
						value={invite.url}
						aria-label="Invite link"
						onfocus={(e) => e.currentTarget.select()}
					/>
					<InviteQr url={invite.url} />
					<p class="muted">Or let them scan this code with their phone camera.</p>
					<div class="row">
						<Button onclick={copy}>
							{#snippet icon()}<Copy size={16} strokeWidth={1.5} />{/snippet}Copy link
						</Button>
						<Button variant="ghost" onclick={share}>
							{#snippet icon()}<Share2 size={16} strokeWidth={1.5} />{/snippet}Share
						</Button>
					</div>
					<p class="muted">
						Only send it to someone you know in real life. They open it while signed in to Cleed and
						accept.
					</p>
				</div>
			{:else}
				<div>
					<Button
						variant="primary"
						loading={creating}
						onclick={createInvite}
						disabled={data.trusted.length >= TRUSTED_MAX}
					>
						Create an invite link
					</Button>
				</div>
			{/if}
		{:else}
			<p class="muted">
				Members under 18 can invite you as a Trusted colleague. Only they can start it, and their
				parent approves. <a href="/help/trusted-colleague">How it works</a>
			</p>
		{/if}

		{#if data.trusted.length}
			<ul class="list">
				{#each data.trusted as t (t.id)}
					<li>
						<a href="/@{t.handle}">{t.name}</a>
						<span class="muted">
							{t.status === 'pending_parent' ? 'Waiting for a parent' : 'Active'}
						</span>
						{#if t.canRemove}
							<Button
								size="sm"
								variant="ghost"
								onclick={() => {
									removing = { id: t.id, name: t.name };
									removeOpen = true;
								}}
							>
								Remove
							</Button>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">No Trusted colleagues yet.</p>
		{/if}
		{#if data.teen}
			<div><Button variant="ghost" onclick={emailParent}>Email my parent the list</Button></div>
		{/if}
	</div>
</section>

<Dialog
	bind:open={removeOpen}
	title="Remove {removing?.name ?? ''}?"
	variant="danger"
	confirmLabel="Remove"
	onconfirm={remove}
>
	<p>Your chat with them closes. They aren’t told.</p>
</Dialog>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
		max-width: var(--max-form);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		font-size: var(--text-small-heading);
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	.muted {
		color: var(--muted);
		margin: 0;
	}

	.invite {
		display: grid;
		gap: var(--space-2);
	}

	.label {
		margin: 0;
		font-weight: 600;
	}

	.link {
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
		font-family: var(--font-code);
		font-size: 13px;
		min-width: 0;
	}

	.link:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.list li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		flex-wrap: wrap;
	}
</style>
