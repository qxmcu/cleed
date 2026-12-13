<!-- Legal checkpoint 14: the grievance form (name, email, category, URL, description, and the
     accuracy box). Anyone can use it, signed in or not. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Select from '#lib/components/Select.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import { api } from '#lib/client/api.ts';

	const KINDS = [
		{ value: '', label: 'Pick a category' },
		{ value: 'general', label: 'Other complaint' },
		{ value: 'prohibited_content', label: 'Content that breaks the law or the rules' },
		{
			value: 'intimate_or_impersonation',
			label: 'Intimate images, nudity, impersonation or a deepfake of me'
		},
		{ value: 'court_or_government', label: 'Court order or government notice' },
		{ value: 'information_request', label: 'Information request from an authority' }
	];
	let kind = $state('');
	let name = $state('');
	let email = $state('');
	let url = $state('');
	let description = $state('');
	let accurate = $state(false);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let sent = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		const local: Record<string, string> = {};
		if (!kind) local.kind = 'Pick what the complaint is about.';
		if (!name.trim()) local.name = 'Add your name.';
		if (!email.trim()) local.email = 'Add your email.';
		if (description.trim().length < 10) local.description = 'Describe the problem.';
		if (!accurate) local.accurate = 'Confirm the complaint is accurate.';
		errors = local;
		if (Object.keys(local).length) return;
		busy = true;
		const res = await api('/grievances', {
			body: { kind, name, email, url, description, accurate }
		});
		busy = false;
		if (!res.ok) return void (errors = { form: res.message });
		sent = true;
	}
</script>

<section class="form" aria-labelledby="grievance-form">
	<h2 id="grievance-form">File a grievance</h2>
	{#if sent}
		<p role="status">
			Received. We acknowledge every complaint within 24 hours, and the deadlines above apply from
			now.
		</p>
	{:else}
		<form onsubmit={submit} novalidate>
			<Select label="Category" options={KINDS} bind:value={kind} error={errors.kind} />
			<TextField label="Your name" bind:value={name} maxlength={120} required error={errors.name} />
			<TextField
				label="Your email"
				kind="email"
				bind:value={email}
				maxlength={254}
				required
				error={errors.email}
			/>
			<TextField label="Link to the content (if any)" kind="url" bind:value={url} maxlength={500} />
			<TextField
				label="What happened"
				kind="multiline"
				bind:value={description}
				maxlength={4000}
				required
				error={errors.description}
			/>
			<Checkbox bind:checked={accurate} required error={errors.accurate}>
				This complaint is accurate to the best of my knowledge
			</Checkbox>
			{#if errors.form}<p class="error" role="alert">{errors.form}</p>{/if}
			<Button type="submit" variant="primary" loading={busy} needsNetwork>Send complaint</Button>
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
