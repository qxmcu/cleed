<!-- A Trusted colleague invite: open (accept), used, expired or invalid; signed out asks to sign in. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ShieldCheck } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let busy = $state(false);
	let error = $state<string | null>(null);
	let done = $state<'active' | 'pending_parent' | null>(null);

	async function accept() {
		busy = true;
		error = null;
		const res = await api<{ status: 'active' | 'pending_parent'; teen: string }>(
			'/trusted/accept',
			{
				body: { token: data.token }
			}
		);
		busy = false;
		if (!res.ok) error = res.message;
		else done = res.data.status;
	}
</script>

<svelte:head>
	<title>Trusted colleague invite · cleed.</title><meta name="robots" content="noindex" />
</svelte:head>

<section class="invite" aria-labelledby="h">
	<ShieldCheck size={40} strokeWidth={1.5} aria-hidden="true" />
	{#if data.view.state === 'open'}
		{#if done === 'active'}
			<h1 id="h">You’re Trusted colleagues</h1>
			<p>You and {data.view.teen.name} can now message each other.</p>
			<Button variant="primary" href="/messages/new?to={data.view.teen.handle}">
				Send a message
			</Button>
		{:else if done === 'pending_parent'}
			<h1 id="h">Waiting for a parent</h1>
			<p>
				We’ve emailed {data.view.teen.name}’s parent or guardian. You can message each other once
				they approve. Nothing can be sent before that.
			</p>
		{:else}
			<h1 id="h">{data.view.teen.name} invited you as a Trusted colleague</h1>
			<p>
				Trusted colleagues can message each other. {#if data.view.needsParent}Because you’re an
					adult,
					{data.view.teen.name}’s parent or guardian has to approve it first. In your chat, photos
					are off, links show as previews only, and every message is checked for safety.{/if}
				<a href="/help/trusted-colleague">How it works</a>
			</p>
			{#if !data.signedIn}
				<Button variant="primary" href="/signin?next={encodeURIComponent(page.url.pathname)}">
					Sign in to accept
				</Button>
			{:else if data.view.own}
				<p class="muted">This is your own invite. Send the link to the person you want to add.</p>
			{:else}
				<div class="row">
					<Button variant="primary" loading={busy} onclick={accept}>Accept</Button>
					<Button variant="ghost" onclick={() => goto('/')}>Not now</Button>
				</div>
			{/if}
			{#if error}<p class="error" role="alert">{error}</p>{/if}
		{/if}
	{:else}
		<h1 id="h">
			{data.view.state === 'expired'
				? 'This invite has expired'
				: data.view.state === 'used'
					? 'This invite has already been used'
					: 'This invite isn’t valid'}
		</h1>
		<p class="muted">Invites work once and for 24 hours. Ask for a new one.</p>
	{/if}
</section>

<style>
	.invite {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
		max-width: var(--max-form);
		padding: var(--space-6) 0;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
	}

	.row {
		display: flex;
		gap: var(--space-2);
	}

	.error {
		color: var(--terracotta-text);
	}
</style>
