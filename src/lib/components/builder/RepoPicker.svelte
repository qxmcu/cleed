<!-- Repo re-import (Settings › Connections): public non-fork repos from the 30-minute grant,
     the ones already imported marked, the rest importable as builds (prefilled, editable). -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import ContentAckDialog from '#lib/components/ContentAckDialog.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';

	type Repo = {
		name: string;
		description: string | null;
		language: string | null;
		url: string;
		imported: boolean;
	};
	type Props = {
		provider: string;
		repos: Repo[];
		isBuilder: boolean;
		needsAck: boolean;
		ondone: () => void;
	};
	let props: Props = $props();

	type Pick = { repo: string; on: boolean; name: string; oneLiner: string };
	// svelte-ignore state_referenced_locally
	let picks = $state<Pick[]>(
		props.repos
			.filter((r) => !r.imported)
			.map((r) => ({
				repo: r.name,
				on: false,
				name: r.name,
				oneLiner: (r.description ?? '').slice(0, 80)
			}))
	);
	const imported = $derived(props.repos.filter((r) => r.imported));
	const chosen = $derived(picks.filter((p) => p.on));
	let busy = $state(false);
	let error = $state('');
	let ackOpen = $state(false);

	async function send(contentAck: boolean) {
		busy = true;
		error = '';
		const res = await api<{ builds: { name: string }[]; held: boolean }>('/me/repos/import', {
			body: {
				builds: chosen.map(({ repo, name, oneLiner }) => ({ repo, name, oneLiner })),
				contentAck
			}
		});
		busy = false;
		if (!res.ok) return void (error = res.message);
		const n = res.data.builds.length;
		toast(
			'success',
			res.data.held
				? 'Your build is waiting for a quick review'
				: `Imported ${n} ${n === 1 ? 'build' : 'builds'}`
		);
		props.ondone();
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!chosen.length) return void (error = 'Pick at least one repo.');
		if (chosen.some((p) => !p.oneLiner.trim()))
			return void (error = 'Add a one-liner for each build.');
		if (props.needsAck) ackOpen = true;
		else void send(false);
	}
</script>

<form onsubmit={submit} novalidate>
	<p class="muted">
		Your public repos on {props.provider === 'gitlab' ? 'GitLab' : 'GitHub'}. This list is available
		for 30 minutes.
	</p>
	{#if !props.isBuilder}
		<p class="muted">Until you’re a Builder, one build waits for a quick review.</p>
	{/if}
	{#if picks.length}
		<ul class="repos" aria-label="Repos to import">
			{#each picks as p (p.repo)}
				<li class:on={p.on}>
					<Checkbox bind:checked={p.on}>{p.repo}</Checkbox>
					{#if p.on}
						<div class="edit">
							<TextField label="Build name" bind:value={p.name} maxlength={60} />
							<TextField label="One-liner" bind:value={p.oneLiner} maxlength={80} />
						</div>
					{/if}
				</li>
			{/each}
		</ul>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<Button type="submit" loading={busy} needsNetwork>
			Import {chosen.length || ''}
			{chosen.length === 1 ? 'build' : 'builds'}
		</Button>
	{:else}
		<p>Every public repo is already a build.</p>
	{/if}
	{#if imported.length}
		<p class="muted">Already builds: {imported.map((r) => r.name).join(', ')}</p>
	{/if}
</form>
<ContentAckDialog bind:open={ackOpen} onaccept={() => send(true)} />

<style>
	form {
		display: grid;
		gap: var(--space-3);
	}

	.muted {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.repos {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.repos li {
		background: var(--raised);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		display: grid;
		gap: var(--space-3);
	}

	.edit {
		display: grid;
		gap: var(--space-3);
	}

	.error {
		color: var(--terracotta-text);
		margin: 0;
	}
</style>
