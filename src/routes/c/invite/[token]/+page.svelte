<!-- A community invite: join, expired or invalid; signed out asks to sign in first. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Lock, Users } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let busy = $state(false);
	let error = $state<string | null>(null);

	async function join() {
		busy = true;
		error = null;
		const res = await api<{ url: string }>(`/community-invites/${data.token}/accept`, {
			body: {}
		});
		busy = false;
		if (!res.ok) error = res.message;
		else await goto(res.data.url);
	}
</script>

<svelte:head>
	<title>Community invite · cleed.</title><meta name="robots" content="noindex" />
</svelte:head>

<section class="invite" aria-labelledby="h">
	{#if data.view?.usable}
		{#if data.view.community.private}<Lock
				size={40}
				strokeWidth={1.5}
				aria-hidden="true"
			/>{:else}<Users size={40} strokeWidth={1.5} aria-hidden="true" />{/if}
		<h1 id="h">Join {data.view.community.name}</h1>
		{#if data.view.community.oneLiner}<p>{data.view.community.oneLiner}</p>{/if}
		<p class="muted">
			{data.view.community.memberCount}
			{data.view.community.memberCount === 1
				? 'member'
				: 'members'}{#if data.view.community.private}
				· Private community: only members see its posts{/if}
		</p>
		{#if !data.signedIn}
			<Button variant="primary" href="/signin?next={encodeURIComponent(page.url.pathname)}">
				Sign in to join
			</Button>
		{:else}
			<div class="row">
				<Button variant="primary" loading={busy} onclick={join}>Join community</Button>
				<Button variant="ghost" onclick={() => goto('/c')}>Not now</Button>
			</div>
		{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
	{:else}
		<h1 id="h">{data.view ? 'This invite has expired' : 'This invite isn’t valid'}</h1>
		<p class="muted">Ask a moderator of the community for a new link.</p>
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
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.error {
		color: var(--terracotta-text);
	}
</style>
