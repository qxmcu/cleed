<!-- Shown to a member invited as a collaborator: Accept or Decline (build-spec › Build page). -->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '../Button.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '../toast.svelte.ts';

	let { buildId }: { buildId: string } = $props();
	let busy = $state(false);

	async function answer(accept: boolean) {
		busy = true;
		const res = await api(`/builds/${buildId}/collaborators/confirm`, { body: { accept } });
		busy = false;
		if (!res.ok) return void toast('error', res.message);
		toast('success', accept ? 'You’re listed as a collaborator' : 'Invite declined');
		await invalidateAll();
	}
</script>

<div class="invite" role="status">
	<p>You were invited as a collaborator on this build.</p>
	<Button size="sm" variant="primary" disabled={busy} onclick={() => answer(true)}>Accept</Button>
	<Button size="sm" variant="ghost" disabled={busy} onclick={() => answer(false)}>Decline</Button>
</div>

<style>
	.invite {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	p {
		margin: 0;
		flex: 1 1 14rem;
	}
</style>
