<!--
  Legal checkpoint 16: export and delete ask for a fresh sign-in with a linked provider. Admin
  tools use it too (back="admin" with the admin page to return to).
-->
<script lang="ts">
	import ProviderLogo from '#lib/components/ProviderLogo.svelte';
	import { PROVIDER_LABELS } from '#lib/shared/providers.ts';
	import type { Provider } from '#lib/shared/providers.ts';

	type Props = {
		providers: Provider[];
		back: 'data' | 'delete' | 'admin';
		/** For back="admin": the admin page to come back to. */
		next?: string;
		mismatch?: boolean;
	};
	let { providers, back, next, mismatch = false }: Props = $props();
	const query = $derived(
		back === 'admin'
			? `reauth=admin&next=${encodeURIComponent(next ?? '/admin')}`
			: `reauth=${back}`
	);
</script>

<div class="reauth">
	<p>To keep your account safe, sign in again with an account you've linked.</p>
	{#if mismatch}
		<p class="error" role="alert">That account isn't linked to this Cleed account. Try another.</p>
	{/if}
	<div class="list">
		{#each providers as p (p)}
			<a class="provider" href="/auth/{p}/start?{query}">
				<ProviderLogo provider={p} />
				<span>Continue with {PROVIDER_LABELS[p]}</span>
			</a>
		{/each}
	</div>
</div>

<style>
	.reauth {
		display: grid;
		gap: var(--space-3);
	}

	p {
		margin: 0;
		color: var(--muted);
	}

	.error {
		color: var(--terracotta-text);
	}

	.list {
		display: grid;
		gap: var(--space-2);
	}

	.provider {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 44px;
		padding: 0 var(--space-4);
		border-radius: var(--radius-button);
		background: var(--raised);
		color: var(--paper);
		text-decoration: none;
	}

	.provider:hover {
		background: var(--hover);
	}

	.provider:active {
		background: var(--pressed);
	}
</style>
