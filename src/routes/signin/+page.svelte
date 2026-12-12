<!-- Sign in (build-spec › Sign in): 4 providers, Turnstile, ?next=, and the error states. -->
<script lang="ts">
	import Logo from '#lib/components/Logo.svelte';
	import ProviderLogo from '#lib/components/ProviderLogo.svelte';
	import { PROVIDER_LABELS, PROVIDER_ORDER } from '#lib/shared/providers.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const name = (p: string | null) =>
		p ? PROVIDER_LABELS[p as keyof typeof PROVIDER_LABELS] : 'your provider';
	const message = $derived.by(() => {
		switch (data.error) {
			case 'cancelled':
				return 'Sign-in cancelled. Try again?';
			case 'unverified':
				return `Verify your email with ${name(data.provider)} first`;
			case 'banned':
				return "This account can't sign in.";
			case 'rate_limited':
				return "You're going a bit fast. Try again in 30 seconds.";
			case 'email_match':
				return `Sign in with ${name(data.provider)}, then link ${name(data.newProvider)} in Settings.`;
			case 'turnstile':
				return "We couldn't confirm you're a person. Try again.";
			case 'expired':
			case 'state':
			case 'provider':
				return "That sign-in didn't finish. Try again.";
			default:
				return null;
		}
	});
</script>

<svelte:head>
	<title>Sign in · cleed.</title>
	{#if data.turnstileSiteKey}
		<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
	{/if}
</svelte:head>

<div class="signin">
	<Logo height={32} />
	<h1>Sign in to Cleed</h1>

	{#if message}
		<p class="alert" class:danger={data.error === 'banned'} role="alert">
			{message}
			{#if data.error === 'banned'}<a href="/appeal">Appeal here</a>{/if}
		</p>
	{/if}

	<form method="GET" class="providers">
		<input type="hidden" name="next" value={data.next} />
		{#if data.turnstileSiteKey}
			<div
				class="cf-turnstile"
				data-sitekey={data.turnstileSiteKey}
				data-appearance="interaction-only"
				data-theme="auto"
			></div>
		{:else if data.devToken}
			<input type="hidden" name="cf-turnstile-response" value="dev" />
		{/if}
		{#each PROVIDER_ORDER as p (p)}
			<button type="submit" class="provider" formaction={`/auth/${p}/start`}>
				<ProviderLogo provider={p} />
				<span>Continue with {PROVIDER_LABELS[p]}</span>
			</button>
		{/each}
	</form>

	<p class="fine">
		New here? Signing in creates your account.
		<a href="/legal/terms">Terms</a> · <a href="/legal/privacy">Privacy</a>
	</p>
</div>

<style>
	.signin {
		max-width: 400px;
		margin: 0 auto;
		padding: var(--space-7) var(--space-4);
		display: grid;
		gap: var(--space-5);
		justify-items: center;
		text-align: center;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		line-height: var(--leading-heading);
		margin: 0;
	}

	.providers {
		display: grid;
		gap: var(--space-3);
		width: 100%;
	}

	.provider {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		min-height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.provider:hover {
		background: var(--hover);
	}

	.provider:active {
		background: var(--pressed);
	}

	.provider:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.fine {
		color: var(--muted);
		font-size: var(--text-secondary);
		margin: 0;
	}

	.alert {
		width: 100%;
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--raised);
		color: var(--ochre-text);
	}

	.alert.danger {
		color: var(--clay-text);
	}

	.fine a,
	.alert a {
		color: var(--terracotta-text);
	}
</style>
