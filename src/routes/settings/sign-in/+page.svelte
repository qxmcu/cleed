<!--
  Settings › Sign-in methods: linked providers with Link / Unlink (the last one can't be
  unlinked), the tip to link two, and Builder status with how it was verified.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import ProviderLogo from '#lib/components/ProviderLogo.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { PROVIDER_LABELS, PROVIDER_ORDER, isProviderName } from '#lib/shared/providers.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const label = (p: string | null) => (isProviderName(p) ? PROVIDER_LABELS[p] : 'That provider');
	const unlinked = $derived(
		PROVIDER_ORDER.filter((p) => !data.identities.some((i) => i.provider === p))
	);
	const METHODS: Record<string, string> = {
		github: 'a GitHub repo',
		gitlab: 'a GitLab repo',
		behance: 'a Behance profile',
		dribbble: 'a Dribbble profile',
		itchio: 'an itch.io profile',
		site: 'a personal site',
		manual: 'a review by the Cleed team'
	};
	const ERRORS: Record<string, string> = {
		taken: 'That account is already a separate Cleed account.',
		cancelled: 'Linking was cancelled. Nothing changed.',
		unverified:
			'That account has no verified email with the provider. Verify it there and try again.',
		rate_limited: 'Too many attempts. Wait a minute and try again.',
		state: 'That link attempt expired. Try again.',
		provider: 'The provider didn’t answer. Try again in a minute.',
		banned: 'That account can’t be linked to Cleed.'
	};

	let confirm = $state<{ id: string; provider: string } | null>(null);
	let confirmOpen = $state(false);
	let busy = $state(false);
	let error = $state<string | null>(null);

	async function unlink() {
		if (!confirm) return;
		busy = true;
		error = null;
		const res = await api(`/me/identities/${confirm.id}`, { method: 'DELETE' });
		busy = false;
		if (!res.ok) return void (error = res.message);
		confirmOpen = false;
		toast('success', `${label(confirm.provider)} unlinked`);
		await invalidateAll();
	}
</script>

<svelte:head><title>Sign-in methods · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Sign-in methods</h2>

	{#if data.linked}
		<p class="ok" role="status">{label(data.linked)} is linked. A security email is on its way.</p>
	{:else if data.already}
		<p class="ok" role="status">{label(data.already)} is already linked. Nothing changed.</p>
	{/if}
	{#if data.error}
		<p class="alert" role="alert">{ERRORS[data.error] ?? ERRORS.provider}</p>
	{/if}

	<ul class="list">
		{#each data.identities as i (i.id)}
			<li>
				{#if isProviderName(i.provider)}<ProviderLogo provider={i.provider} size={18} />{/if}
				<div class="who">
					<strong>{label(i.provider)}</strong>
					<span class="muted">
						{#if i.handle}{i.handle} ·{/if} linked <RelativeTime at={i.linkedAt} />
					</span>
				</div>
				<Button
					size="sm"
					variant="ghost"
					disabled={data.identities.length < 2}
					title={data.identities.length < 2
						? 'Link another method before removing this one.'
						: undefined}
					onclick={() => {
						confirm = { id: i.id, provider: i.provider };
						error = null;
						confirmOpen = true;
					}}
				>
					Unlink
				</Button>
			</li>
		{/each}
	</ul>

	{#if data.identities.length < 2}
		<p class="tip">Link a second method so you’re never locked out.</p>
	{/if}

	{#if unlinked.length}
		<div class="link">
			{#each unlinked as p (p)}
				<a class="provider" href="/auth/{p}/start?link=1">
					<ProviderLogo provider={p} size={18} />
					<span>Link {PROVIDER_LABELS[p]}</span>
				</a>
			{/each}
		</div>
	{/if}

	<h3>Builder status</h3>
	{#if data.isBuilder}
		<p>
			You’re a Builder{#if data.builderMethod && METHODS[data.builderMethod]}, verified with {METHODS[
					data.builderMethod
				]}{/if}.
		</p>
	{:else}
		<p class="muted">
			Not verified yet. Builders post builds straight away; until then, one build waits for a quick
			review.
		</p>
	{/if}
</section>

<Dialog
	bind:open={confirmOpen}
	title="Unlink {label(confirm?.provider ?? null)}?"
	variant="danger"
	confirmLabel="Unlink"
	submitting={busy}
	{error}
	onconfirm={unlink}
>
	<p>You won’t be able to sign in with it until you link it again. Builder status stays.</p>
</Dialog>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		margin: 0;
		font-size: var(--text-section);
	}

	h3 {
		margin: var(--space-4) 0 0;
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.ok,
	.alert,
	.tip {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		font-size: var(--text-secondary);
	}

	.alert {
		border-color: var(--danger-text);
		color: var(--danger-text);
	}

	.tip {
		border-color: var(--rule);
		color: var(--muted);
	}

	.list {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.list li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 60px;
		padding: var(--space-2) 0;
		border-bottom: 1px solid var(--rule);
	}

	.list li > :global(svg) {
		flex: none;
		color: var(--muted);
	}

	.who {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	.who strong {
		font-size: var(--text-secondary);
		font-weight: 550;
	}

	.link {
		display: grid;
		gap: var(--space-2);
		max-width: 400px;
	}

	.provider {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 44px;
		padding: 0 var(--space-4);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		color: var(--text);
		font-weight: 550;
		text-decoration: none;
	}

	.provider :global(svg) {
		flex: none;
		color: var(--muted);
	}

	.provider:hover {
		border-color: var(--muted);
		background: var(--hover);
	}

	.provider:active {
		background: var(--pressed);
	}

	.provider:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}
</style>
