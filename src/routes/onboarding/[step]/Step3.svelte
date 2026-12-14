<!-- Step 3, Your builds: GitHub/GitLab members pick public non-fork repos to import as builds
     (prefilled and editable); others get "Add your first build" or "Verify as a Builder".
     Under-18 members who aren't Builders get teen copy instead, since they can't post builds yet.
     When the 30-minute import grant has run out, "Check my repos" fetches the list again. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ContentAckDialog from '#lib/components/ContentAckDialog.svelte';
	import Skip from './Skip.svelte';
	import { submitStep } from './steps.ts';

	type Repo = {
		name: string;
		description: string | null;
		language: string | null;
		topics: string[];
		url: string;
	};
	type Props = {
		isBuilder: boolean;
		canPost: boolean;
		repoProviders: ('github' | 'gitlab')[];
		repoError: string | null;
		provider: string | null;
		repos: Repo[];
		needsAck: boolean;
	};
	let props: Props = $props();

	type Pick = { repo: string; on: boolean; name: string; oneLiner: string };
	// svelte-ignore state_referenced_locally
	let picks = $state<Pick[]>(
		props.repos.map((r) => ({
			repo: r.name,
			on: false,
			name: r.name,
			oneLiner: (r.description ?? '').slice(0, 80)
		}))
	);
	let busy = $state(false);
	let error = $state('');
	let ackOpen = $state(false);
	const chosen = $derived(picks.filter((p) => p.on));
	const providerName = (p: string) => (p === 'github' ? 'GitHub' : 'GitLab');
	const REPO_ERRORS: Record<string, string> = {
		taken: 'That account is already a separate Cleed account.',
		provider: 'We couldn’t reach your repos just now. Try again in a minute.',
		cancelled: 'Repo check cancelled.',
		unverified: 'That account has no verified email.'
	};

	async function send(contentAck: boolean) {
		busy = true;
		error = '';
		const res = await submitStep(3, {
			builds: chosen.map(({ repo, name, oneLiner }) => ({ repo, name, oneLiner })),
			contentAck
		});
		busy = false;
		if (!res.ok) error = res.message;
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!chosen.length) return void (error = 'Pick at least one repo, or skip this step.');
		if (chosen.some((p) => !p.oneLiner.trim()))
			return void (error = 'Add a one-liner for each build.');
		if (props.needsAck) ackOpen = true;
		else send(false);
	}
</script>

{#if props.repos.length}
	<form onsubmit={submit} novalidate>
		<p class="lead">
			Your public repos{props.provider
				? ` on ${props.provider === 'github' ? 'GitHub' : 'GitLab'}`
				: ''}. Pick the ones to show as builds.
		</p>
		{#if !props.isBuilder}
			<p class="note">
				Builder status lets you post builds straight away. Until then, one build waits for a quick
				review.
			</p>
		{/if}
		<ul class="repos">
			{#each picks as p, i (p.repo)}
				<li class:on={p.on}>
					<Checkbox bind:checked={p.on}>
						{p.repo}{#if props.repos[i]?.language}<span class="lang">
								· {props.repos[i]?.language}
							</span>{/if}
					</Checkbox>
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
		<Button type="submit" variant="primary" full loading={busy} needsNetwork>
			Import {chosen.length || ''}
			{chosen.length === 1 ? 'build' : 'builds'}
		</Button>
		<Skip step={3} />
	</form>
	<ContentAckDialog bind:open={ackOpen} onaccept={() => send(true)} />
{:else}
	{#if props.canPost}
		<EmptyState
			illustration="import"
			title="Add your first build"
			text="Once setup is done, add a build from the editor, or verify as a Builder at /verify-builder to post builds straight away."
		/>
	{:else}
		<EmptyState
			illustration="import"
			title="Builds come with Builder status"
			text="Members under 18 post builds once they are verified as a Builder. Checking your repos can verify you now, or you can do it later at /verify-builder."
		/>
	{/if}
	{#if props.repoError}
		<p class="error" role="alert">
			{REPO_ERRORS[props.repoError] ?? 'The repo check didn’t finish. Try again.'}
		</p>
	{/if}
	{#if props.repoProviders.length}
		<div class="check">
			{#each props.repoProviders as p (p)}
				<Button href={`/auth/${p}/start?repos=onboarding`} data-sveltekit-reload>
					Check my repos on {providerName(p)}
				</Button>
			{/each}
		</div>
	{/if}
	<Skip step={3} />
{/if}

<style>
	form {
		display: grid;
		gap: var(--space-4);
	}

	.check {
		display: grid;
		gap: var(--space-2);
	}

	.lead,
	.note {
		margin: 0;
	}

	.note,
	.lang {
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
		background: var(--surface);
		border-radius: var(--radius-card);
		padding: var(--space-3) var(--space-4);
		display: grid;
		gap: var(--space-3);
	}

	.repos li.on {
		background: var(--raised);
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
