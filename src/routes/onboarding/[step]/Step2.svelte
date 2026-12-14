<!-- Step 2, Preferences: 3+ interests, swear masking (adults), theme, and the two optional
     consents (Legal checkpoints 4 and 5), each unticked by default. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import RadioGroup from '#lib/components/RadioGroup.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import Skip from './Skip.svelte';
	import { submitStep } from './steps.ts';
	import { applyTheme, type Theme } from '#lib/shared/theme.ts';
	import { INTEREST_GROUPS, INTERESTS_MAX } from '#lib/shared/interests.ts';

	type Props = {
		topics: { id: string; label: string; group: string }[];
		picked: string[];
		adult: boolean;
		prefs: { swearMask: boolean; personalise: boolean; showMature: boolean };
		theme: string;
	};
	let props: Props = $props();
	let picked = $state<string[]>(untrack(() => [...props.picked]));
	let swear = $state(untrack(() => (props.prefs.swearMask ? 'yes' : 'no')));
	let theme = $state(untrack(() => props.theme));
	let personalisation = $state(untrack(() => props.prefs.personalise));
	let matureContent = $state(untrack(() => props.prefs.showMature));
	let busy = $state(false);
	let error = $state('');

	function toggle(id: string) {
		if (picked.includes(id)) picked = picked.filter((p) => p !== id);
		else if (picked.length >= INTERESTS_MAX) error = `Pick up to ${INTERESTS_MAX} interests.`;
		else picked = [...picked, id];
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (picked.length < 3) return void (error = 'Pick at least 3 interests.');
		busy = true;
		const res = await submitStep(2, {
			interests: picked,
			swearMask: props.adult ? swear === 'yes' : true,
			theme,
			personalisation: props.adult && personalisation,
			matureContent: props.adult && matureContent
		});
		busy = false;
		if (!res.ok) error = res.message;
		else if (theme) applyTheme(theme as Theme);
	}
</script>

<form onsubmit={submit} novalidate>
	<fieldset>
		<legend>Pick 3 or more interests</legend>
		{#each INTEREST_GROUPS as g (g.id)}
			<p class="group" id="ig-{g.id}">{g.label}</p>
			<div class="chips" role="group" aria-labelledby="ig-{g.id}">
				{#each props.topics.filter((t) => t.group === g.id) as t (t.id)}
					<button
						type="button"
						class="chip"
						aria-pressed={picked.includes(t.id)}
						onclick={() => toggle(t.id)}
					>
						{t.label}
					</button>
				{/each}
			</div>
		{/each}
		<p class="count" aria-live="polite">{picked.length} picked</p>
	</fieldset>

	{#if props.adult}
		<RadioGroup
			legend="Mask swear words?"
			name="swear"
			inline
			bind:value={swear}
			options={[
				{ value: 'yes', label: 'Yes' },
				{ value: 'no', label: 'No' }
			]}
		/>
	{/if}
	<RadioGroup
		legend="Theme"
		name="theme"
		inline
		bind:value={theme}
		options={[
			{ value: 'dark', label: 'Dark' },
			{ value: 'paper', label: 'Paper' },
			{ value: 'system', label: 'System' }
		]}
	/>

	{#if props.adult}
		<fieldset class="optional">
			<legend>Optional</legend>
			<Checkbox bind:checked={personalisation}>Learn from what I read to tune my News</Checkbox>
			<Checkbox bind:checked={matureContent}>Show Mature posts (blurred, tap to reveal)</Checkbox>
			<p class="note">Both are off unless you tick them. Change them anytime in Settings.</p>
		</fieldset>
	{/if}

	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<Button type="submit" variant="primary" full loading={busy} needsNetwork>Continue</Button>
	<Skip step={2} />
</form>

<style>
	form,
	fieldset {
		display: grid;
		gap: var(--space-4);
	}

	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
	}

	legend {
		font-weight: 600;
		margin-bottom: var(--space-3);
	}

	.group {
		margin: var(--space-4) 0 var(--space-2);
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.chip {
		min-height: var(--tap);
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		cursor: pointer;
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

	.chip:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.count,
	.note {
		color: var(--muted);
		font-size: var(--text-secondary);
		margin: 0;
	}

	.error {
		color: var(--terracotta-text);
		margin: 0;
	}
</style>
