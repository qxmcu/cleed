<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { PROVIDER_LABELS, PROVIDER_ORDER } from '#lib/shared/providers.ts';
</script>

<svelte:head><title>Appeal · cleed.</title><meta name="robots" content="noindex" /></svelte:head>

<section>
	<h1>Appeal</h1>
	<p>Sign in with a provider linked to your account to view your ban and appeal.</p>
	{#each PROVIDER_ORDER as provider (provider)}
		<Button href={'/auth/' + provider + '/start?appeal=latest'}>
			Continue with {PROVIDER_LABELS[provider]}
		</Button>
	{/each}
</section>

<style>
	section {
		display: grid;
		gap: var(--space-3);
		max-width: 560px;
	}
</style>
