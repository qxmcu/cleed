<!--
  Start a group chat: a name, people to invite (they join from Requests) and, for community
  owners and mods, the community it belongs to and who can join. States: form, saving, error.
-->
<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import RadioGroup from '#lib/components/RadioGroup.svelte';
	import Select from '#lib/components/Select.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { GROUP_NAME_MAX } from '#lib/shared/groups.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let name = $state('');
	let handles = $state('');
	// svelte-ignore state_referenced_locally
	let community = $state(data.community ?? '');
	let access = $state<'community' | 'invite'>('community');
	let busy = $state(false);
	let error = $state<string | null>(null);

	async function create(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = null;
		const res = await api<{ id: string; skipped: { handle: string }[] }>('/groups', {
			body: {
				name,
				community: community || undefined,
				access: community ? access : 'invite',
				handles: handles
					.split(/[\s,]+/)
					.map((h) => h.trim())
					.filter(Boolean)
			}
		});
		busy = false;
		if (!res.ok) return void (error = res.message);
		if (res.data.skipped.length)
			toast(
				'info',
				`Couldn’t invite ${res.data.skipped.map((s) => '@' + s.handle).join(', ')}. Open Group info to see why.`
			);
		await invalidate('dm:inbox');
		await goto(`/messages/${res.data.id}`, { replaceState: true });
	}
</script>

<svelte:head><title>New group · cleed.</title></svelte:head>

<section class="new" aria-labelledby="new-group-h">
	<h2 id="new-group-h">New group</h2>
	<p class="muted">
		{data.teen
			? 'Groups you start are for members under 18. You can add people who follow you.'
			: 'Groups you start are for members 18 and over.'} Invited people join from their Requests.
	</p>
	<form class="form" onsubmit={create}>
		<TextField label="Group name" bind:value={name} maxlength={GROUP_NAME_MAX} required />
		<TextField
			label="Invite people (handles, comma separated)"
			bind:value={handles}
			placeholder="@ana, @ben"
		/>
		{#if data.communities.length}
			<Select
				label="Community"
				bind:value={community}
				options={[
					{ value: '', label: 'None (a private group)' },
					...data.communities.map((c) => ({ value: c.slug, label: `c/${c.slug} · ${c.name}` }))
				]}
			/>
			{#if community}
				<RadioGroup
					legend="Who can join"
					name="access"
					bind:value={access}
					options={[
						{
							value: 'community',
							label: 'Everyone in the community (listed on the community page)'
						},
						{ value: 'invite', label: 'Only people you invite (private, not listed)' }
					]}
				/>
			{/if}
		{/if}
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<div class="actions">
			<Button variant="primary" type="submit" loading={busy} needsNetwork>Create group</Button>
			<Button href="/messages">Cancel</Button>
		</div>
	</form>
</section>

<style>
	.new {
		display: grid;
		gap: var(--space-4);
		max-width: 36rem;
	}

	h2 {
		margin: 0;
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.form {
		display: grid;
		gap: var(--space-4);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
</style>
