<!--
  Settings › Sessions: each signed-in device with its last activity; Sign out on any other
  device, and Sign out everywhere else. States: list, only this device, error.
-->
<script lang="ts">
	import { invalidate } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let busy = $state<string | null>(null);
	let confirmAll = $state(false);
	const others = $derived(data.sessions.filter((s) => !s.current));

	async function signOut(id: string) {
		busy = id;
		const res = await api(`/me/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
		busy = null;
		if (!res.ok) return toast('error', res.message);
		toast('success', 'Signed out on that device');
		await invalidate('app:sessions');
	}

	async function signOutOthers() {
		busy = 'all';
		const res = await api('/me/sessions', { method: 'DELETE' });
		busy = null;
		confirmAll = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', 'Signed out everywhere else');
		await invalidate('app:sessions');
	}
</script>

<svelte:head><title>Sessions · Settings · cleed.</title></svelte:head>

<section class="page" aria-labelledby="sessions-h">
	<h2 id="sessions-h">Sessions</h2>
	<p class="muted">
		Where your account is signed in. If you see a device you don’t know, sign it out, then check
		your <a href="/settings/sign-in">sign-in methods</a>.
	</p>
	{#if data.failed}
		<p class="error" role="alert">Sessions aren’t loading. Try again in a minute.</p>
	{:else}
		<ul class="list">
			{#each data.sessions as s (s.id)}
				<li>
					<div>
						<p class="device">
							{s.device ?? 'Unknown device'}{#if s.current}<span class="tag">This device</span>{/if}
						</p>
						<p class="muted">
							{s.city ? `${s.city} · ` : ''}Active <RelativeTime at={s.lastSeen} /> · signed in
							<RelativeTime at={s.createdAt} />
						</p>
					</div>
					{#if !s.current}
						<Button
							variant="secondary"
							loading={busy === s.id}
							onclick={() => signOut(s.id)}
							aria-label="Sign out {s.device ?? 'this device'}"
						>
							Sign out
						</Button>
					{/if}
				</li>
			{/each}
		</ul>
		{#if others.length}
			<Button variant="secondary" onclick={() => (confirmAll = true)}>
				Sign out everywhere else
			</Button>
		{:else}
			<p class="muted">You’re only signed in on this device.</p>
		{/if}
	{/if}
</section>

<Dialog
	bind:open={confirmAll}
	title="Sign out everywhere else?"
	variant="confirm"
	confirmLabel="Sign out"
	submitting={busy === 'all'}
	onconfirm={signOutOthers}
>
	Every other device and browser will need to sign in again. This one stays signed in.
</Dialog>

<style>
	.page {
		display: grid;
		gap: var(--space-3);
	}

	h2 {
		margin: 0;
		font-family: var(--font-heading);
	}

	.list {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.list li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	.device,
	.muted {
		margin: 0;
	}

	.device {
		font-weight: 600;
	}

	.tag {
		margin-left: var(--space-2);
		padding: 0 var(--space-2);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 500;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
	}
</style>
