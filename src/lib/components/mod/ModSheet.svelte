<!--
  The Moderate sheet that the ⋯ menu opens on a post, comment or profile, for admins and the
  community's mods. Same decision panel as the admin queue, so moderators act where they are.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Dialog from '../Dialog.svelte';
	import Skeleton from '../Skeleton.svelte';
	import Button from '../Button.svelte';
	import ModPanel from './ModPanel.svelte';
	import { api } from '#lib/client/api.ts';
	import { modSheet, runDecision, type ModRequest } from '#lib/client/moderation.svelte.ts';
	import type { TriageItem, communityItem } from '#lib/server/moderation/triage.ts';

	type Item = TriageItem | Awaited<ReturnType<typeof communityItem>>;
	let item = $state<Item | null>(null);
	let error = $state<string | null>(null);
	let loading = $state(false);

	async function load(key: string) {
		loading = true;
		error = null;
		item = null;
		const res = await api<Item>('/mod/item?key=' + encodeURIComponent(key));
		loading = false;
		if (res.ok) item = res.data;
		else error = res.status === 403 ? 'You don’t have access to moderate this.' : res.message;
	}
	$effect(() => {
		if (modSheet.open && modSheet.key) void load(modSheet.key);
	});

	function act(request: ModRequest) {
		modSheet.open = false;
		runDecision(request, { ondone: () => void invalidateAll() });
	}
</script>

<Dialog bind:open={modSheet.open} title="Moderate" size="lg">
	{#if loading}
		<Skeleton variant="card" label="Loading the decision" />
	{:else if error}
		<p role="alert">{error}</p>
		<Button onclick={() => load(modSheet.key)}>Try again</Button>
	{:else if item}
		<ModPanel {item} {act} />
	{/if}
</Dialog>
