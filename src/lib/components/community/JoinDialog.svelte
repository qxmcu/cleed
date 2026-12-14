<!--
  Joining a community that asks for terms: its numbered rules with an unticked "I accept the
  rules" box (only when it has rules), and a user flair picker (required when the mods made it
  mandatory, otherwise optional). Also finishes joining for members who joined before the terms
  existed. Posts the choice to /communities/:slug/join.
-->
<script lang="ts">
	import Dialog from '#lib/components/Dialog.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import CommunityFlairPicker from './CommunityFlairPicker.svelte';
	import { api } from '#lib/client/api.ts';
	import type { CommunityFlair } from '#lib/shared/communities.ts';

	type Props = {
		open?: boolean;
		slug: string;
		name: string;
		rules: { id: string; title: string; text: string }[];
		userFlairs: CommunityFlair[];
		userFlairRequired: boolean;
		/** Already a member, finishing the terms. */
		finishing?: boolean;
		onjoined: (userFlairId: string | null) => void;
	};
	let {
		open = $bindable(false),
		slug,
		name,
		rules,
		userFlairs,
		userFlairRequired,
		finishing = false,
		onjoined
	}: Props = $props();

	let accepted = $state(false);
	let flair = $state<string | null>(null);
	let submitting = $state(false);
	let problem = $state<string | null>(null);
	let rulesError = $state<string | undefined>();
	let flairError = $state<string | undefined>();

	async function submit() {
		rulesError = rules.length && !accepted ? 'Tick the box to accept the rules.' : undefined;
		flairError = userFlairRequired && !flair ? 'Pick a flair to join.' : undefined;
		if (rulesError || flairError) return;
		submitting = true;
		problem = null;
		const res = await api(`/communities/${slug}/join`, {
			method: 'POST',
			body: { acceptRules: accepted, ...(flair ? { userFlairId: flair } : {}) }
		});
		submitting = false;
		if (!res.ok) return void (problem = res.message);
		open = false;
		onjoined(flair);
	}
</script>

<Dialog
	bind:open
	title={finishing ? `Finish joining ${name}` : `Join ${name}`}
	variant="confirm"
	confirmLabel={finishing ? 'Done' : 'Join'}
	size="md"
	{submitting}
	error={problem}
	onconfirm={submit}
>
	{#if rules.length}
		<p class="lead">Read the rules of c/{slug} before you join.</p>
		<ol class="rules">
			{#each rules as r (r.id)}<li><strong>{r.title}</strong><span>{r.text}</span></li>{/each}
		</ol>
		<Checkbox bind:checked={accepted} error={rulesError}>I accept the rules of c/{slug}</Checkbox>
	{/if}
	{#if userFlairs.length}
		<CommunityFlairPicker
			label={userFlairRequired ? 'Your flair here (required)' : 'Your flair here (optional)'}
			flairs={userFlairs}
			bind:value={flair}
			allowNone={!userFlairRequired}
			error={flairError}
		/>
	{/if}
</Dialog>

<style>
	.lead {
		margin: 0 0 var(--space-3);
	}

	.rules {
		display: grid;
		gap: var(--space-3);
		max-height: 40dvh;
		margin: 0 0 var(--space-4);
		padding-left: var(--space-5);
		overflow-y: auto;
	}

	.rules li {
		display: grid;
		gap: var(--space-1);
	}

	.rules span {
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
