<!--
  Admin re-sign-in (Moderation › Admin console): admin tools need an OAuth sign-in within the last
  24 hours. Signed-in admins pick a linked provider and return to the admin page.
-->
<script lang="ts">
	import Reauth from '#lib/components/settings/Reauth.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign in again · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<section class="page" aria-labelledby="h">
	<h1 id="h">Sign in again for admin tools</h1>
	<p class="lead">
		Admin tools need a sign-in from the last 24 hours. It takes a moment, and you'll come straight
		back.
	</p>
	{#if data.error}<p class="error" role="alert">{data.error}</p>{/if}
	<Reauth providers={data.providers} back="admin" next={data.next} mismatch={data.mismatch} />
</section>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
		max-width: 480px;
		margin-inline: auto;
		padding: var(--space-6) var(--space-4);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
	}

	.lead {
		margin: 0;
		color: var(--muted);
	}

	.error {
		margin: 0;
		color: var(--terracotta-text);
	}
</style>
