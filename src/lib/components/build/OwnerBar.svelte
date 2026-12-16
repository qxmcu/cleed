<!--
  Owner-only bar on the build page (build-spec › Build page, item 7): Edit, Change status, Pin to
  profile, Request feedback (adds to the queue if eligible), Make feedback private, Delete, plus
  collaborators (they appear once they confirm).
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '../Button.svelte';
	import Dialog from '../Dialog.svelte';
	import Select from '../Select.svelte';
	import TextField from '../TextField.svelte';
	import Toggle from '../Toggle.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '../toast.svelte.ts';
	import { QUEUE_COST } from '#lib/shared/progression.ts';

	type Props = {
		buildId: string;
		status: string;
		featured: boolean;
		feedbackPrivate: boolean;
		queued: boolean;
		queueCredits: number;
		collaborators: { id: string; handle: string; name: string }[];
		ondelete: () => void;
	};
	let {
		buildId,
		status,
		featured,
		feedbackPrivate,
		queued,
		queueCredits,
		collaborators,
		ondelete
	}: Props = $props();

	const STATUSES = [
		{ value: 'idea', label: 'Idea' },
		{ value: 'wip', label: 'WIP' },
		{ value: 'launched', label: 'Launched' }
	];
	let current = $state('');
	let pinned = $state(false);
	let priv = $state(false);
	$effect.pre(() => {
		current = status;
		pinned = featured;
		priv = feedbackPrivate;
	});

	async function patch(body: Record<string, unknown>, ok: string): Promise<boolean> {
		const res = await api(`/builds/${buildId}`, { method: 'PATCH', body });
		if (!res.ok) {
			toast('error', res.message);
			return false;
		}
		toast('success', ok);
		await invalidateAll();
		return true;
	}

	async function changeStatus(v: string) {
		if (v === status) return;
		if (!(await patch({ status: v }, 'Status updated'))) current = status;
	}

	async function pin(on: boolean) {
		if (!(await patch({ featured: on }, on ? 'Pinned to your profile' : 'Unpinned'))) pinned = !on;
	}

	async function makePrivate(on: boolean) {
		if (!(await patch({ feedbackPrivate: on }, on ? 'Feedback is private' : 'Feedback is public')))
			priv = !on;
	}

	let requesting = $state(false);
	async function requestFeedback() {
		requesting = true;
		const res = await api(`/builds/${buildId}/request-feedback`, { body: {} });
		requesting = false;
		if (!res.ok) return void toast('error', res.message);
		toast('success', 'Added to the feedback queue');
		await invalidateAll();
	}

	let collabOpen = $state(false);
	let handle = $state('');
	let collabError = $state<string | null>(null);
	let adding = $state(false);
	async function addCollaborator() {
		collabError = null;
		if (!handle.trim()) return void (collabError = 'Enter a handle.');
		adding = true;
		const res = await api(`/builds/${buildId}/collaborators`, { body: { handle } });
		adding = false;
		if (!res.ok) return void (collabError = res.message);
		toast('success', 'Invite sent. They show here once they confirm.');
		handle = '';
	}
	async function removeCollaborator(id: string) {
		const res = await api(`/builds/${buildId}/collaborators/${id}`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		await invalidateAll();
	}
</script>

<section class="owner" aria-label="Your build">
	<div class="row">
		<Button size="sm" href="/edit/{buildId}">Edit</Button>
		<div class="status">
			<Select label="Status" options={STATUSES} bind:value={current} hideLabel />
		</div>
		<Button size="sm" variant="ghost" onclick={() => changeStatus(current)} disabled={current === status}
			>Change status</Button
		>
		<Button size="sm" variant="ghost" onclick={() => (collabOpen = true)}>Collaborators</Button>
		<Button size="sm" variant="ghost" href="/discover/new?build={buildId}">Discover listing</Button>
		<Button size="sm" variant="ghost" href="/forms/new?build={buildId}">Feedback form</Button>
		<Button size="sm" variant="danger" onclick={ondelete}>Delete</Button>
	</div>
	<div class="row">
		<Toggle bind:checked={pinned} onchange={pin}>Pin to profile</Toggle>
		<Toggle bind:checked={priv} onchange={makePrivate}>Make feedback private</Toggle>
	</div>
	<div class="row">
		{#if queued}
			<p class="muted">In the feedback queue until it gets 3 full reviews.</p>
		{:else}
			<Button
				size="sm"
				variant="secondary"
				loading={requesting}
				disabled={queueCredits < QUEUE_COST}
				onclick={requestFeedback}>Request feedback</Button
			>
			<p class="muted">
				{queueCredits >= QUEUE_COST
					? `Uses ${QUEUE_COST} of your ${queueCredits} queue credits.`
					: `Review ${QUEUE_COST} builds with helpful full reviews to get featured (${queueCredits} of ${QUEUE_COST}).`}
			</p>
		{/if}
	</div>
</section>

<Dialog bind:open={collabOpen} title="Collaborators" variant="info">
	<div class="collab">
		{#if collaborators.length}
			<ul>
				{#each collaborators as c (c.id)}
					<li>
						<a href="/@{c.handle}">{c.name}</a>
						<Button size="sm" variant="ghost" onclick={() => removeCollaborator(c.id)}>Remove</Button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">No confirmed collaborators yet.</p>
		{/if}
		<TextField label="Invite by handle" placeholder="@handle" bind:value={handle} error={collabError ?? undefined} />
		<Button size="sm" loading={adding} onclick={addCollaborator}>Send invite</Button>
		<p class="muted">Up to 5. They appear on the build after they confirm.</p>
	</div>
</Dialog>

<style>
	.owner {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		font-size: var(--text-secondary);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		align-items: center;
	}

	.status {
		min-width: 8rem;
	}

	.status :global(select) {
		min-height: var(--control-sm);
		font-size: var(--text-caption);
	}

	.muted {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.collab {
		display: grid;
		gap: var(--space-3);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	li {
		display: flex;
		justify-content: space-between;
		align-items: center;
	}
</style>
