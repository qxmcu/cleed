<!--
  Legal checkpoint 15: Terms or Privacy materially changed. A blocking dialog on the next visit
  with what changed (3–5 bullets) and a link to the full diff. Accept, or Export my data /
  Delete account. Reading still works if it is closed with Escape; posting stays refused on the
  server until the member accepts.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import { api } from '#lib/client/api.ts';

	type Page = { slug: string; title: string; version: string; changes: string[] };
	let { pages }: { pages: Page[] } = $props();

	let el = $state<HTMLDialogElement>();
	let busy = $state(false);
	let error = $state<string | null>(null);

	$effect(() => {
		if (el && !el.open) el.showModal();
	});

	async function accept() {
		busy = true;
		error = null;
		const res = await api('/me/policy/accept', { body: {} });
		busy = false;
		if (!res.ok) return void (error = res.message);
		el?.close();
		await invalidateAll();
	}
</script>

<dialog
	bind:this={el}
	class="policy"
	aria-labelledby="policy-title"
	oncancel={(e) => e.preventDefault()}
>
	<h2 id="policy-title">We updated our terms</h2>
	{#each pages as p (p.slug)}
		<section>
			<h3>{p.title} (v{p.version})</h3>
			{#if p.changes.length}
				<ul>
					{#each p.changes as change, i (i)}<li>{change}</li>{/each}
				</ul>
			{/if}
			<a href="/legal/{p.slug}/changes">See the full changes</a>
		</section>
	{/each}
	<p class="muted">You can keep reading either way. To keep posting, accept the new version.</p>
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<div class="actions">
		<Button variant="primary" loading={busy} onclick={accept} needsNetwork>Accept</Button>
		<Button variant="ghost" href="/settings/data">Export my data</Button>
		<Button variant="ghost" href="/settings/delete">Delete account</Button>
	</div>
</dialog>

<style>
	.policy {
		width: min(100% - 2 * var(--space-4), 520px);
		padding: var(--space-5);
		border: 0;
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--paper);
	}

	.policy::backdrop {
		background: var(--scrim);
	}

	h2 {
		font-family: var(--font-heading);
		margin: 0 0 var(--space-4);
	}

	h3 {
		font-size: var(--text-body);
		margin: 0 0 var(--space-2);
	}

	section {
		margin-bottom: var(--space-4);
	}

	ul {
		margin: 0 0 var(--space-2);
		padding-left: var(--space-5);
	}

	a {
		color: var(--terracotta-text);
	}

	.muted {
		color: var(--muted);
	}

	.error {
		color: var(--terracotta-text);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
</style>
