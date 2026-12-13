<!-- Settings › Preferences: theme (Dark, Paper or System), applied at once and saved to the
     account; for adults, Show Mature posts and Learn from what I read (Legal checkpoints 4 and 5,
     each recorded when turned on or off). -->
<script lang="ts">
	import { page } from '$app/state';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { parseTheme, type Theme } from '#lib/shared/theme.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let showMature = $state(data.showMature);
	// svelte-ignore state_referenced_locally
	let personalise = $state(data.personalise);

	async function save(key: 'showMature' | 'personalise', value: boolean) {
		const res = await api('/me/prefs', { method: 'PATCH', body: { [key]: value } });
		if (!res.ok) {
			toast('error', res.message);
			if (key === 'showMature') showMature = !value;
			else personalise = !value;
		} else toast('success', 'Saved');
	}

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
	{#if data.adult}
		<div class="card toggles">
			<h3>Content</h3>
			<Toggle
				bind:checked={showMature}
				description="Blurred until you tap to reveal."
				onchange={(v) => save('showMature', v)}
			>
				Show Mature posts
			</Toggle>
			<Toggle
				bind:checked={personalise}
				description="Tunes your News using what you open. Off means interests only."
				onchange={(v) => save('personalise', v)}
			>
				Learn from what I read
			</Toggle>
		</div>
	{:else}
		<p class="muted">
			Mature posts and reading-based personalisation are off for accounts under 18.
		</p>
	{/if}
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

	.toggles {
		justify-items: stretch;
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}
</style>
