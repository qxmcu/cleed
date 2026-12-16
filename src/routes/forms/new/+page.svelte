<!-- New feedback form: pick the build, then build the questions. -->
<script lang="ts">
	import { goto } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Select from '#lib/components/Select.svelte';
	import FormBuilder from '#lib/components/forms/FormBuilder.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let buildId = $derived(data.build);
	let busy = $state(false);
	let serverError = $state('');

	async function create(v: { title: string; intro: string; questions: unknown[] }) {
		busy = true;
		const res = await api<{ id: string }>('/forms', { body: { buildId, ...v } });
		busy = false;
		if (!res.ok) return void (serverError = res.message);
		await goto(`/forms/${res.data.id}`);
	}
</script>

<svelte:head><title>New feedback form · cleed.</title></svelte:head>

<section class="new" aria-labelledby="new-title">
	<p class="back"><a href="/forms">Feedback forms</a></p>
	<h1 id="new-title">New feedback form</h1>
	{#if !data.builds.length}
		<EmptyState title="Post a build first" text="Forms belong to a build you’ve posted.">
			{#snippet action()}<Button href="/new?type=build">Post a build</Button>{/snippet}
		</EmptyState>
	{:else}
		<Select
			label="Build"
			options={data.builds.map((b) => ({ value: b.id, label: b.name }))}
			bind:value={buildId}
		/>
		<FormBuilder submitLabel="Create form" {busy} {serverError} onsubmit={create} />
	{/if}
</section>

<style>
	.new {
		display: grid;
		gap: var(--space-4);
		width: 100%;
		max-width: var(--max-form);
	}

	.back {
		margin: 0;
		font-size: var(--text-secondary);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}
</style>
