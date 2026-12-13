<!--
  /verify-builder: four ways to become a Builder (build-spec › Key user flow 4, Legal checkpoint 9
  for the page fetch). GitHub/GitLab re-check through OAuth; Behance, Dribbble or itch.io with a
  code in the bio (checked by a job within 15 minutes); a personal site with a meta tag (checked
  at once); or one build through the manual queue.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Select from '#lib/components/Select.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = $derived(data.status);

	const METHODS = [
		{ value: 'behance', label: 'Behance', hint: 'https://www.behance.net/yourname' },
		{ value: 'dribbble', label: 'Dribbble', hint: 'https://dribbble.com/yourname' },
		{ value: 'itchio', label: 'itch.io', hint: 'https://yourname.itch.io' }
	] as const;
	const ERRORS: Record<string, string> = {
		taken: 'That account is already a separate Cleed account.',
		provider: 'We couldn’t reach your repos just now. Try again in a minute.',
		cancelled: 'Check cancelled.',
		unverified: 'That account has no verified email.'
	};

	let bioMethod = $state<string>('behance');
	let bioUrl = $state('');
	let bioCode = $state<string | null>(null);
	let bioConsent = $state(false);
	let bioBusy = $state(false);
	let bioError = $state<string | undefined>();

	let siteUrl = $state('');
	let siteCode = $state<string | null>(null);
	let siteConsent = $state(false);
	let siteBusy = $state(false);
	let siteError = $state<string | undefined>();

	async function getCode(method: string, url: string) {
		const res = await api<{ code: string }>('/me/builder/code', { body: { method, url } });
		return res.ok ? { code: res.data.code } : { error: res.message };
	}

	async function bioGetCode(e: SubmitEvent) {
		e.preventDefault();
		bioError = undefined;
		const r = await getCode(bioMethod, bioUrl);
		if ('error' in r) bioError = r.error;
		else bioCode = r.code;
	}
	async function bioCheck() {
		bioBusy = true;
		bioError = undefined;
		const res = await api('/me/builder/checks', {
			body: { method: bioMethod, url: bioUrl, consent: bioConsent }
		});
		bioBusy = false;
		if (!res.ok) return void (bioError = res.message);
		toast('success', 'Check queued. You’ll get a bell within 15 minutes.');
		bioCode = null;
		bioConsent = false;
		await invalidateAll();
	}

	async function siteGetCode(e: SubmitEvent) {
		e.preventDefault();
		siteError = undefined;
		const r = await getCode('site', siteUrl);
		if ('error' in r) siteError = r.error;
		else siteCode = r.code;
	}
	async function siteCheck() {
		siteBusy = true;
		siteError = undefined;
		const res = await api<{ check: { status: string; detail: string | null } }>(
			'/me/builder/checks',
			{ body: { method: 'site', url: siteUrl, consent: siteConsent } }
		);
		siteBusy = false;
		if (!res.ok) return void (siteError = res.message);
		if (res.data.check.status === 'passed') {
			toast('success', 'You’re a Builder now. You can remove the tag.');
			await invalidateAll();
		} else siteError = res.data.check.detail ?? 'We couldn’t find the tag.';
	}

	const hintFor = (m: string) => METHODS.find((x) => x.value === m)?.hint ?? '';
	const latest = $derived(s?.checks[0] ?? null);
</script>

<svelte:head><title>Become a Builder · cleed.</title></svelte:head>

<div class="vb">
	<h1>Become a Builder</h1>
	<p class="muted">
		Builders post builds straight away, show up on Ship Friday and can start communities. Pick any
		one way below.
	</p>

	{#if !s}
		<EmptyState
			illustration="server-error"
			title="Couldn’t load your Builder status"
			text="Something went wrong on our side. Try again in a minute."
		>
			{#snippet action()}<Button href="/verify-builder">Try again</Button>{/snippet}
		</EmptyState>
	{:else if s.isBuilder}
		<EmptyState
			illustration="welcome"
			title="You’re a Builder"
			text={data.checked
				? 'Your repos passed the check.'
				: 'Post builds straight away and enter Ship Friday.'}
		>
			{#snippet action()}<Button variant="primary" href="/new?type=build">
					Post a build
				</Button>{/snippet}
		</EmptyState>
		{#if latest?.status === 'passed' && latest.method !== 'site'}
			<p class="note">You can remove {latest.code} from your bio now.</p>
		{/if}
	{:else}
		{#if data.error}
			<p class="error" role="alert">{ERRORS[data.error] ?? 'Something went wrong.'}</p>
		{:else if data.checked && !data.passed}
			<p class="note" role="status">
				We checked your repos. To pass, one public repo needs to be your own (not a fork), not
				empty, and pushed in the last 12 months.
			</p>
		{/if}

		<section class="card" aria-labelledby="git">
			<h2 id="git">GitHub or GitLab</h2>
			<p class="muted">
				Sign in with the provider so Cleed can read your public repo list once. If the account isn’t
				linked yet, it gets linked to this one.
			</p>
			<div class="row">
				<Button variant="primary" href="/auth/github/start?repos=verify" data-sveltekit-reload>
					Check with GitHub
				</Button>
				<Button href="/auth/gitlab/start?repos=verify" data-sveltekit-reload>
					Check with GitLab
				</Button>
			</div>
		</section>

		<section class="card" aria-labelledby="bio">
			<h2 id="bio">Behance, Dribbble or itch.io</h2>
			{#if latest && latest.method !== 'site' && latest.status === 'pending'}
				<p class="note" role="status">
					Checking {latest.targetUrl} for {latest.code}. You’ll get a bell within 15 minutes.
				</p>
			{:else}
				{#if latest && latest.method !== 'site' && latest.status === 'failed'}
					<p class="error">{latest.detail}</p>
				{/if}
				<form onsubmit={bioGetCode}>
					<Select
						label="Site"
						bind:value={bioMethod}
						options={METHODS.map((m) => ({ value: m.value, label: m.label }))}
					/>
					<TextField
						label="Profile address"
						kind="url"
						bind:value={bioUrl}
						placeholder={hintFor(bioMethod)}
						error={bioCode ? undefined : bioError}
					/>
					<Button type="submit">Get my code</Button>
				</form>
				{#if bioCode}
					<p>Add this to your bio, save it, then tap Check now:</p>
					<p class="code"><code>{bioCode}</code></p>
					<Checkbox bind:checked={bioConsent}>
						Cleed will read your public profile page once to find the code.
					</Checkbox>
					{#if bioError}<p class="error" role="alert">{bioError}</p>{/if}
					<Button variant="ghost" loading={bioBusy} disabled={!bioConsent} onclick={bioCheck}>
						Check now
					</Button>
				{/if}
			{/if}
		</section>

		<section class="card" aria-labelledby="site">
			<h2 id="site">Personal site</h2>
			<form onsubmit={siteGetCode}>
				<TextField
					label="Site address"
					kind="url"
					bind:value={siteUrl}
					placeholder="https://yourname.dev"
					error={siteCode ? undefined : siteError}
				/>
				<Button type="submit">Get my tag</Button>
			</form>
			{#if siteCode}
				<p>Add this inside your page’s <code>&lt;head&gt;</code>, publish, then tap Check now:</p>
				<p class="code"><code>&lt;meta name="cleed-verify" content="{siteCode}"&gt;</code></p>
				<Checkbox bind:checked={siteConsent}>
					Cleed will read your public profile page once to find the code.
				</Checkbox>
				{#if siteError}<p class="error" role="alert">{siteError}</p>{/if}
				<Button variant="ghost" loading={siteBusy} disabled={!siteConsent} onclick={siteCheck}>
					Check now
				</Button>
			{/if}
		</section>

		<section class="card" aria-labelledby="manual">
			<h2 id="manual">Manual review</h2>
			{#if s.request?.status === 'open'}
				<p class="note" role="status">Your build is waiting for review. An admin will look soon.</p>
				{#if s.request.postId}<a href="/b/{s.request.postId}">See your build</a>{/if}
			{:else if s.request?.status === 'declined'}
				<p class="muted">Your last build wasn’t approved. Check your bell for what was missing.</p>
			{:else}
				<p class="muted">
					Post one build. It waits for a quick review, and an admin approves it or explains what’s
					missing.
				</p>
				<Button href="/new?type=build">Post a build for review</Button>
			{/if}
		</section>
	{/if}
</div>

<style>
	.vb {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		max-width: var(--max-text);
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	h2 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-small-heading);
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		min-width: 0;
	}

	form {
		display: grid;
		gap: var(--space-3);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
	}

	.note {
		color: var(--ochre-text);
	}

	.error {
		color: var(--terracotta-text);
	}

	.code {
		overflow-wrap: anywhere;
		font-family: var(--font-mono);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--raised);
	}
</style>
