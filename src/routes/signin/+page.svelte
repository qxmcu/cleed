<!-- Sign in (build-spec › Sign in): 4 providers, ?next=, and the error states. No Turnstile: the
     OAuth provider is the bot check, and RL_AUTH limits attempts per IP. -->
<script lang="ts">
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
			case 'signup_paused':
				return 'Sign-ups are paused.';
			case 'viral_mode':
				return data.position
					? `Cleed is very busy. Your sign-up queue position is ${data.position}.`
					: 'Cleed is very busy.';
			case 'rate_limited':
				return "You're going a bit fast. Try again in 30 seconds.";
			case 'email_match':
				return `Sign in with ${name(data.provider)}, then link ${name(data.newProvider)} in Settings.`;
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
</svelte:head>

<div class="signin">
	<h1>Sign in to Cleed</h1>

	{#if message}
		<p class="alert" class:danger={data.error === 'banned'} role="alert">
			{message}
			{#if data.error === 'banned'}<a href="/appeal">Appeal here</a>{/if}
		</p>
	{/if}

	<form method="GET" class="providers">
		<input type="hidden" name="next" value={data.next} />
		{#each PROVIDER_ORDER as p (p)}
			<button type="submit" class="provider" formaction={`/auth/${p}/start`}>
				<ProviderLogo provider={p} size={18} />
				<span>Continue with {PROVIDER_LABELS[p]}</span>
			</button>
		{/each}
	</form>

	<p class="fine">
		New here? Signing in creates your account.
		<span class="links">
			<a href="/legal/terms">Terms</a> · <a href="/legal/privacy">Privacy</a>
		</span>
	</p>
</div>

<style>
	.signin {
		display: grid;
		gap: var(--space-5);
		width: 100%;
		max-width: 400px;
		margin: 0 auto;
		padding: var(--space-6) 0 var(--space-7);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	.providers {
		display: grid;
		gap: var(--space-2);
	}

	.provider {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 48px;
		padding: 0 var(--space-4);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--text);
		font: inherit;
		font-weight: 550;
		text-align: left;
		cursor: pointer;
	}

	.provider :global(svg) {
		flex: none;
		color: var(--muted);
	}

	.provider:hover {
		border-color: var(--muted);
		background: var(--hover);
	}

	.provider:hover :global(svg) {
		color: var(--text);
	}

	.provider:active {
		background: var(--pressed);
	}

	.provider:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.fine {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.alert {
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		color: var(--text);
		font-size: var(--text-secondary);
	}

	.alert.danger {
		border-color: var(--danger-text);
		color: var(--danger-text);
	}

	.fine a,
	.alert a {
		color: var(--text);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
</style>
