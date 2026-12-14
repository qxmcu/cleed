<!--
  Settings › Delete account (build-spec › Settings; Key user flow 12; Legal checkpoint 16): what
  gets deleted vs kept, an offer to export first, a fresh sign-in, typing the handle to confirm,
  then a 14-day grace period with Cancel deletion.
-->
<script lang="ts">
	import { istDate } from '#lib/shared/format.ts';
	import { goto, invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Reauth from '#lib/components/settings/Reauth.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let typed = $state('');
	let confirmOpen = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);
	// "@handle" (as the hint shows) and "handle" both match.
	const plain = $derived(typed.trim().replace(/^@/, ''));
	const matches = $derived(plain.toLowerCase() === data.handle.toLowerCase());

	async function del() {
		busy = true;
		error = null;
		const res = await api('/me/delete', { body: { handle: plain } });
		busy = false;
		if (!res.ok) return void (error = res.message);
		confirmOpen = false;
		// Signed out everywhere: the next page is the signed-out home.
		await goto('/', { invalidateAll: true });
		toast('info', 'Your account will be deleted in 14 days. Sign in before then to cancel.');
	}

	async function cancel() {
		busy = true;
		const res = await api('/me/delete/cancel', { body: {} });
		busy = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', 'Deletion cancelled. Welcome back.');
		await invalidateAll();
		await goto('/');
	}
</script>

<svelte:head><title>Delete account · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Delete account</h2>

	{#if data.status === 'deleting' && data.deletesAt}
		<div class="card">
			<h3>Your account is scheduled for deletion</h3>
			<p>
				It will be deleted for good on {istDate(data.deletesAt)}. Until then you can cancel and keep
				everything.
			</p>
			<Button variant="primary" loading={busy} onclick={cancel} needsNetwork>
				Cancel deletion
			</Button>
		</div>
	{:else}
		<div class="card">
			<h3>What happens</h3>
			<ul>
				<li>Your profile, posts, builds and devlogs are deleted, with their images.</li>
				<li>
					Your comments on other people's posts are shown as "[deleted]", with the text erased.
				</li>
				<li>
					Consent records and the public moderation log are kept for as long as the law requires,
					without your posts.
				</li>
				<li>You're signed out everywhere, and you have 14 days to change your mind.</li>
			</ul>
			<p>
				Want a copy first? <a href="/settings/data">Export your data</a>.
			</p>
		</div>

		<div class="card">
			{#if data.reauthUntil}
				<TextField
					label="Type your handle to confirm"
					bind:value={typed}
					hint={'@' + data.handle}
					maxlength={20}
				/>
				<Button variant="danger" disabled={!matches} onclick={() => (confirmOpen = true)}>
					Delete my account
				</Button>
			{:else}
				<Reauth providers={data.providers} back="delete" mismatch={data.mismatch} />
			{/if}
		</div>
	{/if}
</section>

<Dialog
	bind:open={confirmOpen}
	title="Delete your account?"
	variant="danger"
	confirmLabel="Delete account"
	submitting={busy}
	{error}
	onconfirm={del}
>
	<p>@{data.handle} will be deleted in 14 days. Signing in before then lets you cancel.</p>
</Dialog>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		font-size: var(--text-small-heading);
		margin: 0;
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		justify-items: start;
	}

	.card :global(.field) {
		width: 100%;
	}

	ul {
		margin: 0;
		padding-left: var(--space-5);
		color: var(--muted);
	}

	p {
		margin: 0;
	}

	a {
		color: var(--terracotta-text);
	}
</style>
