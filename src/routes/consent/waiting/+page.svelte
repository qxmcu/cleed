<!-- Teen path: the read-only "awaiting parent" screen with Resend (3 a day), Change email and
     Continue reading (build-spec › Teen path and consent). -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	type Waiting = NonNullable<typeof data.waiting>;
	let override = $state<Waiting | null>(null);
	const waiting = $derived(override ?? data.waiting);
	let changing = $state(false);
	let email = $state('');
	let busy = $state(false);
	let status = $state<string | null>(null);
	let error = $state<string | null>(null);

	async function resend(withEmail: boolean) {
		busy = true;
		error = null;
		status = null;
		const res = await api<{ waiting: Waiting }>('/consent/resend', {
			body: withEmail ? { email: email.trim() } : {}
		});
		busy = false;
		if (!res.ok) return void (error = res.message);
		override = res.data.waiting;
		changing = false;
		status = 'Email sent.';
	}
</script>

<svelte:head><title>Waiting for your parent · Cleed</title></svelte:head>

<div class="wrap">
	<EmptyState
		illustration="teen-waiting"
		headingLevel={1}
		title="We've emailed your parent or guardian"
		text="Until they approve, you can read everything but can't post."
	/>
	{#if waiting}
		<p class="meta">
			Sent to {waiting.sentTo}. The link expires <RelativeTime at={waiting.expiresAt} />.
		</p>
		{#if changing}
			<form
				onsubmit={(e) => {
					e.preventDefault();
					resend(true);
				}}
			>
				<TextField label="Parent or guardian's email" kind="email" bind:value={email} required />
				<div class="row">
					<Button type="submit" variant="primary" loading={busy} needsNetwork>Send</Button>
					<Button variant="ghost" onclick={() => (changing = false)}>Cancel</Button>
				</div>
			</form>
		{:else}
			<div class="row">
				<Button
					variant="primary"
					loading={busy}
					disabled={waiting.resendsLeft === 0}
					onclick={() => resend(false)}
					needsNetwork
				>
					Resend email
				</Button>
				<Button onclick={() => (changing = true)} disabled={waiting.resendsLeft === 0}>
					Change email
				</Button>
				<Button variant="ghost" href="/">Continue reading</Button>
			</div>
			<p class="meta">
				{waiting.resendsLeft === 0
					? 'You can resend 3 times a day. Try again tomorrow.'
					: `${waiting.resendsLeft} resends left today.`}
			</p>
		{/if}
	{:else}
		<div class="row"><Button variant="ghost" href="/">Continue reading</Button></div>
	{/if}
	<p role="status" class="meta">{status ?? ''}</p>
	{#if error}<p role="alert" class="error">{error}</p>{/if}
	<p class="meta">
		What's different for under-18s is explained in <a href="/legal/teens">
			Teen Safety and Parental Consent
		</a>.
	</p>
</div>

<style>
	.wrap {
		display: grid;
		gap: var(--space-4);
		max-width: 560px;
		margin: 0 auto;
		padding: var(--space-5) 0 var(--space-7);
	}

	form {
		display: grid;
		gap: var(--space-3);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		justify-content: center;
	}

	.meta {
		color: var(--muted);
		text-align: center;
		margin: 0;
	}

	.error {
		color: var(--terracotta-text);
		text-align: center;
	}

	a {
		color: var(--terracotta-text);
	}
</style>
