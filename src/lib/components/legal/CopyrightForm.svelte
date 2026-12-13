<!-- Legal checkpoint 13: the copyright notice (Rule 75 details) with all three boxes required. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import { api } from '#lib/client/api.ts';

	let f = $state({
		name: '',
		email: '',
		address: '',
		work: '',
		url: '',
		proof: '',
		notFairDealing: ''
	});
	let accurate = $state(false);
	let authorised = $state(false);
	let suit = $state(false);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let sent = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const local: Record<string, string> = {};
		if (!f.name.trim()) local.name = 'Add the owner’s name.';
		if (!f.email.trim()) local.email = 'Add your email.';
		if (!f.address.trim()) local.address = 'Add a postal address.';
		if (f.work.trim().length < 10) local.work = 'Describe the work.';
		if (!f.url.trim()) local.url = 'Add the link to the copy on Cleed.';
		if (!f.proof.trim()) local.proof = 'Add proof of ownership.';
		if (f.notFairDealing.trim().length < 10)
			local.notFairDealing = 'Explain why this isn’t fair dealing.';
		if (!accurate) local.accurate = 'Confirm the information is accurate.';
		if (!authorised) local.authorised = 'Confirm you are the owner or authorised to act.';
		if (!suit) local.suit = 'Confirm you will file a suit and send the court order within 21 days.';
		errors = local;
		if (Object.keys(local).length) return;
		busy = true;
		const res = await api('/copyright-notices', { body: { ...f, accurate, authorised, suit } });
		busy = false;
		if (!res.ok) return void (errors = { form: res.message });
		sent = true;
	}
</script>

<section class="form" aria-labelledby="copyright-form">
	<h2 id="copyright-form">Send a copyright notice</h2>
	{#if sent}
		<p role="status">Received. We review copyright notices within 36 hours.</p>
	{:else}
		<form onsubmit={submit} novalidate>
			<TextField
				label="Owner’s name"
				bind:value={f.name}
				maxlength={120}
				required
				error={errors.name}
			/>
			<TextField
				label="Your email"
				kind="email"
				bind:value={f.email}
				maxlength={254}
				required
				error={errors.email}
			/>
			<TextField
				label="Postal address"
				kind="multiline"
				rows={2}
				bind:value={f.address}
				maxlength={500}
				required
				error={errors.address}
			/>
			<TextField
				label="The work you own"
				kind="multiline"
				bind:value={f.work}
				maxlength={2000}
				required
				error={errors.work}
			/>
			<TextField
				label="Link to the copy on Cleed"
				kind="url"
				bind:value={f.url}
				maxlength={500}
				required
				error={errors.url}
			/>
			<TextField
				label="Proof of ownership"
				kind="multiline"
				hint="For example a registration number, a link to the original or the date it was first published."
				bind:value={f.proof}
				maxlength={2000}
				required
				error={errors.proof}
			/>
			<TextField
				label="Why this isn’t fair dealing"
				kind="multiline"
				bind:value={f.notFairDealing}
				maxlength={2000}
				required
				error={errors.notFairDealing}
			/>
			<Checkbox bind:checked={accurate} required error={errors.accurate}>
				The information is accurate
			</Checkbox>
			<Checkbox bind:checked={authorised} required error={errors.authorised}>
				I'm the owner or authorised to act
			</Checkbox>
			<Checkbox bind:checked={suit} required error={errors.suit}>
				I'll file a suit and send the court order within 21 days
			</Checkbox>
			{#if errors.form}<p class="error" role="alert">{errors.form}</p>{/if}
			<Button type="submit" variant="primary" loading={busy} needsNetwork>Send notice</Button>
		</form>
	{/if}
</section>

<style>
	.form {
		margin-top: var(--space-6);
		padding: var(--space-4);
		background: var(--surface);
		border-radius: var(--radius-card);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0 0 var(--space-4);
	}

	form {
		display: grid;
		gap: var(--space-4);
		justify-items: start;
	}

	form > :global(*) {
		width: 100%;
	}

	form > :global(button) {
		width: auto;
	}

	.error {
		color: var(--terracotta-text);
		margin: 0;
	}
</style>
