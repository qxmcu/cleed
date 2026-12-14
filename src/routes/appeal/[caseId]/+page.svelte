<script lang="ts">
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import { page } from '$app/state';
	import { APPEAL_REVIEW_NOTE } from '#lib/shared/policy.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const providers = [
		['github', 'GitHub'],
		['google', 'Google'],
		['discord', 'Discord'],
		['gitlab', 'GitLab']
	];
	const status: Record<string, string> = {
		open: APPEAL_REVIEW_NOTE,
		upheld: 'Your appeal was reviewed and the decision was upheld.',
		overturned: 'Your appeal was approved.'
	};
</script>

<svelte:head><title>Appeal · cleed.</title><meta name="robots" content="noindex" /></svelte:head>

<main class="appeal">
	<h1>Appeal</h1>
	{#if data.decision}
		<p>{data.decision.message}</p>
		<dl>
			<dt>Reason</dt>
			<dd>{data.decision.reason}</dd>
			<dt>Evidence summary</dt>
			<dd>{data.decision.evidence}</dd>
		</dl>
		{#if data.decision.lifted}<p>Your ban has been lifted.</p>{/if}
		{#if form?.message}<p role="status">{form.message}</p>{/if}
		{#if data.decision.status}
			{#if status[data.decision.status] !== form?.message}<p>{status[data.decision.status]}</p>{/if}
		{:else if !data.decision.appealable}
			<p>This is a note from the moderators. It isn’t a strike, so there’s nothing to appeal.</p>
		{:else}
			<form method="POST" use:enhance>
				<input type="hidden" name="_csrf" value={page.data.csrfToken} />
				<label>
					Explain the context <textarea name="text" required maxlength="1000" rows="5"></textarea>
				</label>
				<label>Link (optional) <input name="link" type="url" maxlength="1000" /></label>
				<Button variant="primary" type="submit">Send appeal</Button>
			</form>
		{/if}
	{:else}
		{#if data.ban}
			<p>Sign in with a provider linked to your account to view this decision.</p>
			<nav aria-label="Sign-in providers">
				{#each providers as [id, label] (id)}
					<a href={'/auth/' + id + '/start?appeal=' + data.caseId}>{label}</a>
				{/each}
			</nav>
		{:else}
			<p>Sign in to view this decision.</p>
			<Button
				variant="primary"
				href={'/signin?next=' + encodeURIComponent('/appeal/' + data.caseId)}
			>
				Sign in
			</Button>
		{/if}
	{/if}
</main>

<style>
	.appeal {
		display: grid;
		gap: var(--space-4);
		max-width: 640px;
		padding: var(--space-4);
		margin-inline: auto;
	}

	form,
	label,
	nav {
		display: grid;
		gap: var(--space-2);
	}

	nav a {
		display: flex;
		align-items: center;
		min-height: 44px;
	}

	input,
	textarea {
		min-height: 44px;
		color: var(--paper);
		background: var(--raised);
		border: 0;
		padding: var(--space-2);
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0 0 var(--space-2);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
