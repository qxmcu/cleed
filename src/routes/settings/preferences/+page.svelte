<!-- Settings › Preferences: theme (Dark, Paper or System). Applies at once on this device and is saved
     to the account. -->
<script lang="ts">
	import { page } from '$app/state';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { parseTheme, type Theme } from '#lib/shared/theme.ts';

	// The avatar menu may have changed it since the page loaded: read what is applied now.
	let theme = $state<Theme>(
		parseTheme(
			typeof document !== 'undefined'
				? document.documentElement.dataset.theme
				: (page.data.theme as string)
		)
	);
	// svelte-ignore state_referenced_locally
	let saved: Theme = theme;

	$effect(() => {
		if (theme === saved) return;
		const next = theme;
		saved = next;
		void api('/me/prefs', { method: 'PATCH', body: { theme: next } }).then((res) => {
			if (!res.ok) toast('error', res.message);
		});
	});
</script>

<svelte:head><title>Preferences · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Preferences</h2>
	<div class="card">
		<h3 id="theme-h">Theme</h3>
		<p class="muted">System follows your device’s light or dark setting.</p>
		<ThemeSwitch bind:theme />
	</div>
</section>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		font-size: var(--text-small-heading);
		margin: 0;
	}

	.card {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}
</style>
