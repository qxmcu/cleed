<!-- Settings › Preferences: theme (Dark, Paper or System), applied at once and saved to the
     account; interests (at least 3) that rank the News For you tab; the Home tab that opens first;
     Reduce motion; GIFs on tap; for adults, Mask swear words, Show Mature posts and Learn from
     what I read (Legal checkpoints 4 and 5, each recorded when turned on or off). -->
<script lang="ts">
	import { page } from '$app/state';
	import { invalidateAll } from '$app/navigation';
	import RadioGroup from '#lib/components/RadioGroup.svelte';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { parseTheme, type Theme } from '#lib/shared/theme.ts';
	import { INTEREST_GROUPS, INTEREST_TOPICS, INTERESTS_MAX } from '#lib/shared/interests.ts';
	import { Check } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let showMature = $state(data.showMature);
	// svelte-ignore state_referenced_locally
	let personalise = $state(data.personalise);

	// svelte-ignore state_referenced_locally
	let gifsOnTap = $state(data.gifsOnTap);
	// svelte-ignore state_referenced_locally
	let swearMask = $state(data.swearMask);
	// svelte-ignore state_referenced_locally
	let reduceMotion = $state(data.reduceMotion);

	type ToggleKey = 'showMature' | 'personalise' | 'gifsOnTap' | 'swearMask' | 'reduceMotion';
	async function save(key: ToggleKey, value: boolean) {
		const res = await api('/me/prefs', { method: 'PATCH', body: { [key]: value } });
		if (!res.ok) {
			toast('error', res.message);
			if (key === 'showMature') showMature = !value;
			else if (key === 'gifsOnTap') gifsOnTap = !value;
			else if (key === 'swearMask') swearMask = !value;
			else if (key === 'reduceMotion') reduceMotion = !value;
			else personalise = !value;
			return;
		}
		toast('success', 'Saved');
		if (key === 'reduceMotion') document.documentElement.dataset.reduceMotion = String(value);
		// Masking changes how every page renders text: reload the data with the new setting.
		if (key === 'swearMask') await invalidateAll();
	}

	const FEED_TAB_OPTIONS = [
		{ value: 'following', label: 'Following' },
		{ value: 'latest', label: 'Latest' },
		{ value: 'top', label: 'Top' },
		{ value: 'discussions', label: 'Discussions' }
	];
	// svelte-ignore state_referenced_locally
	let defaultTab = $state(data.defaultTab);
	// svelte-ignore state_referenced_locally
	let savedTab = data.defaultTab;
	$effect(() => {
		if (defaultTab === savedTab) return;
		const next = defaultTab;
		void api('/me/prefs', { method: 'PATCH', body: { defaultTab: next } }).then((res) => {
			if (res.ok) {
				savedTab = next;
				toast('success', 'Saved');
			} else {
				toast('error', res.message);
				defaultTab = savedTab;
			}
		});
	});

	// svelte-ignore state_referenced_locally
	let interests = $state<string[]>([...data.interests]);
	let interestError = $state<string | null>(null);
	async function toggleInterest(id: string) {
		const before = interests;
		const next = interests.includes(id) ? interests.filter((t) => t !== id) : [...interests, id];
		if (next.length > INTERESTS_MAX) {
			interestError = `Pick up to ${INTERESTS_MAX} interests.`;
			return;
		}
		interests = next;
		// Under 3, the pick changes here only; it saves once there are 3 (a member who skipped
		// onboarding step 2 starts from none).
		if (next.length < 3) {
			interestError = `Pick ${3 - next.length} more to save your interests.`;
			return;
		}
		interestError = null;
		const res = await api('/me/interests', { method: 'PUT', body: { interests: next } });
		if (!res.ok) {
			interests = before;
			toast('error', res.message);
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
	<div class="card">
		<h3 id="interests-h">Interests</h3>
		<p class="muted">They rank your News For you tab. Pick 3 to {INTERESTS_MAX}.</p>
		{#each INTEREST_GROUPS as g (g.id)}
			<p class="group" id="ig-{g.id}">{g.label}</p>
			<div class="chips" role="group" aria-labelledby="ig-{g.id}">
				{#each INTEREST_TOPICS.filter((t) => t.group === g.id) as t (t.id)}
					<button
						type="button"
						class="chip"
						aria-pressed={interests.includes(t.id)}
						onclick={() => toggleInterest(t.id)}
					>
						{#if interests.includes(t.id)}<Check
								size={14}
								strokeWidth={2}
								aria-hidden="true"
							/>{/if}
						{t.label}
					</button>
				{/each}
			</div>
		{/each}
		{#if interestError}<p class="muted" role="status">{interestError}</p>{/if}
	</div>
	<div class="card">
		<h3>Home feed</h3>
		<RadioGroup
			legend="Tab that opens first"
			name="default-tab"
			options={FEED_TAB_OPTIONS}
			bind:value={defaultTab}
			inline
		/>
	</div>
	<div class="card toggles">
		<h3>Motion</h3>
		<Toggle
			bind:checked={reduceMotion}
			description="Turns off animations on Cleed, whatever your device is set to."
			onchange={(v) => save('reduceMotion', v)}
		>
			Reduce motion
		</Toggle>
	</div>
	<div class="card toggles">
		<h3>GIFs</h3>
		<Toggle
			bind:checked={gifsOnTap}
			description="GIFs in comments and chats stay still until you tap Show GIF. On by default for accounts under 18."
			onchange={(v) => save('gifsOnTap', v)}
		>
			Show GIFs only after a tap
		</Toggle>
	</div>
	{#if data.adult}
		<div class="card toggles">
			<h3>Content</h3>
			<Toggle
				bind:checked={swearMask}
				description="Hides swear words in posts and comments. Slurs are always masked."
				onchange={(v) => save('swearMask', v)}
			>
				Mask swear words
			</Toggle>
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
			Mature posts and reading-based personalisation are off, and swear words are masked, for
			accounts under 18.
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

	.group {
		margin: var(--space-3) 0 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.chip {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		font-size: var(--text-caption);
		font-weight: 500;
		cursor: pointer;
	}

	.chip::before {
		content: '';
		position: absolute;
		inset: -4px 0;
	}

	.chip:hover {
		background: var(--hover);
	}

	.chip:active {
		background: var(--pressed);
	}

	.chip[aria-pressed='true'] {
		background: var(--selected);
		font-weight: 600;
	}
</style>
