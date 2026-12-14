<!-- A community invite: join, expired or invalid; signed out asks to sign in first. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Lock, Users } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import CommunityFlairPicker from '#lib/components/community/CommunityFlairPicker.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let busy = $state(false);
	let error = $state<string | null>(null);
	let accepted = $state(false);
	let flair = $state<string | null>(null);
	let rulesError = $state<string | undefined>();
	let flairError = $state<string | undefined>();

	async function join() {
		const v = data.view;
		rulesError = v?.rules.length && !accepted ? 'Tick the box to accept the rules.' : undefined;
		flairError = v?.userFlairRequired && !flair ? 'Pick a flair to join.' : undefined;
		if (rulesError || flairError) return;
		busy = true;
		error = null;
		const res = await api<{ url: string }>(`/community-invites/${data.token}/accept`, {
			body: { acceptRules: accepted, ...(flair ? { userFlairId: flair } : {}) }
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
			{#if data.view.rules.length}
				<h2>Rules</h2>
				<ol class="rules">
					{#each data.view.rules as r (r.id)}<li>
							<strong>{r.title}</strong><span class="muted">{r.text}</span>
						</li>{/each}
				</ol>
				<Checkbox bind:checked={accepted} error={rulesError}>
					I accept the rules of c/{data.view.community.slug}
				</Checkbox>
			{/if}
			{#if data.view.userFlairs.length}
				<CommunityFlairPicker
					label={data.view.userFlairRequired
						? 'Your flair here (required)'
						: 'Your flair here (optional)'}
					flairs={data.view.userFlairs}
					bind:value={flair}
					allowNone={!data.view.userFlairRequired}
					error={flairError}
				/>
			{/if}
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

	h2 {
		margin: var(--space-3) 0 0;
		font-size: var(--text-small-heading);
	}

	.rules {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding-left: var(--space-5);
	}

	.rules li {
		display: grid;
		gap: var(--space-1);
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
