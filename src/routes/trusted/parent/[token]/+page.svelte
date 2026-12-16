<!-- The parent's Trusted colleague page. Names only, never messages. -->
<script lang="ts">
	import { invalidate } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let guardian = $state(false);
	let guardianError = $state<string | undefined>();
	let busy = $state(false);
	let removing = $state<{ id: string; name: string } | null>(null);
	let removeOpen = $state(false);

	async function decide(decision: 'approve' | 'decline') {
		if (decision === 'approve' && !guardian) {
			guardianError = 'Confirm you’re their parent or guardian.';
			return;
		}
		busy = true;
		const res = await api(`/trusted/parent/${data.token}/decision`, {
			body: { decision, guardian }
		});
		busy = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', decision === 'approve' ? 'Approved' : 'Declined');
		await invalidate('trusted:parent');
	}

	async function remove() {
		if (!removing) return;
		const res = await api(`/trusted/parent/${data.token}/remove`, { body: { id: removing.id } });
		removeOpen = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', `${removing.name} removed`);
		await invalidate('trusted:parent');
	}
</script>

<svelte:head>
	<title>Trusted colleagues · cleed.</title><meta name="robots" content="noindex" />
</svelte:head>

<section class="parent" aria-labelledby="h">
	{#if data.view.state !== 'open'}
		<h1 id="h">This link isn’t valid any more</h1>
		<p class="muted">Ask your child to send you a new one from Settings › Messages on Cleed.</p>
	{:else}
		<h1 id="h">{data.view.teen.name}’s Trusted colleagues</h1>
		<p class="muted">
			Trusted colleagues can send private messages to @{data.view.teen.handle}. You see names only,
			never messages. <a href="/help/trusted-colleague">How Trusted colleagues work</a>
		</p>

		{#if data.view.pending}
			<div class="card" role="region" aria-labelledby="pending-h">
				<h2 id="pending-h">Waiting for you</h2>
				{#if data.view.pending.expired}
					<p>This request expired. Nothing can be sent.</p>
				{:else}
					<p>
						<strong>{data.view.pending.name}</strong> (<a
							href="/@{data.view.pending.handle}"
							target="_blank"
							rel="noopener"
						>
							@{data.view.pending.handle}
						</a>), an adult, accepted an invite from {data.view.teen.name}. If you approve, they can
						message each other. In their chat, photos are off, links show as previews only, and
						every message is checked for safety.
					</p>
					<Checkbox bind:checked={guardian} error={guardianError}>
						I’m the parent or lawful guardian of @{data.view.teen.handle}.
					</Checkbox>
					<div class="row">
						<Button variant="primary" loading={busy} onclick={() => decide('approve')}>
							Approve
						</Button>
						<Button onclick={() => decide('decline')}>Decline</Button>
					</div>
				{/if}
			</div>
		{/if}

		<div class="card">
			<h2>Current list</h2>
			{#if data.view.colleagues.length}
				<ul class="list">
					{#each data.view.colleagues as t (t.id)}
						<li>
							<span>
								{t.name}
								<span class="muted">
									@{t.handle} · {t.adult ? 'adult' : 'under 18'}{t.status === 'pending_parent'
										? ' · waiting for you'
										: ''}
								</span>
							</span>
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
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">No Trusted colleagues.</p>
			{/if}
		</div>
	{/if}
</section>

<Dialog
	bind:open={removeOpen}
	title="Remove {removing?.name ?? ''}?"
	variant="danger"
	confirmLabel="Remove"
	onconfirm={remove}
>
	<p>Their chat closes straight away. They aren’t told who removed them.</p>
</Dialog>

<style>
	.parent {
		display: grid;
		gap: var(--space-4);
		max-width: var(--max-form);
		padding: var(--space-5) 0 var(--space-7);
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	h2 {
		font-size: var(--text-small-heading);
		margin: 0;
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
	}

	.row {
		display: flex;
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
		justify-content: space-between;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
</style>
