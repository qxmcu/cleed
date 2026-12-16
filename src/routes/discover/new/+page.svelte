<!--
  Build discovery › List a build (or edit a listing). Fields: the build, a tagline (≤ 80), a
  short description (≤ 500), repo and live links (https only) and a square logo, cropped and
  resized in the browser to 256 × 256 and kept under 200 KB. Before it goes up, the AI checks the
  form and marks fields to fix; it also gives an estimate shown beside the listing. A listed
  build shows its top-4 badges with README snippets. States: no builds yet, uploads off (no logo
  field), saving, fixes needed, error, listed.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import CopyField from '#lib/components/forms/CopyField.svelte';
	import { topBadge } from '#lib/shared/badges.ts';
	import type { ListingField } from '#lib/shared/discover.ts';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Select from '#lib/components/Select.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { squareLogo } from '#lib/client/compress.ts';
	import {
		DISCOVER_DESCRIPTION_MAX,
		DISCOVER_LOGO_SIZE,
		DISCOVER_TAGLINE_MAX
	} from '#lib/shared/discover.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let build = $state('');
	let tagline = $state('');
	let description = $state('');
	let repoUrl = $state('');
	let liveUrl = $state('');
	let logoKey = $state<string | null>(null);
	let logoPreview = $state<string | null>(null);
	let busy = $state(false);
	let uploading = $state(false);
	let error = $state<string | null>(null);
	let fixes = $state<Partial<Record<ListingField, string>>>({});
	const origin = $derived(String(page.data.origin ?? page.url.origin));
	const badges = $derived(
		data.draft?.listed
			? data.draft.badges.map((b) =>
					topBadge(origin, data.draft!.id, b.board, data.draft!.url, data.draft!.name)
				)
			: []
	);

	$effect(() => {
		const d = data.draft;
		build = d?.id ?? '';
		tagline = d?.tagline ?? '';
		description = d?.description ?? '';
		repoUrl = d?.repoUrl ?? '';
		liveUrl = d?.liveUrl ?? '';
		logoKey = d?.logoKey ?? null;
		logoPreview = null;
	});

	function chooseBuild(id: string) {
		if (id && id !== data.draft?.id) void goto(`/discover/new?build=${id}`, { replaceState: true });
	}
	$effect(() => chooseBuild(build));

	async function pickLogo(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		uploading = true;
		error = null;
		const blob = await squareLogo(file, DISCOVER_LOGO_SIZE).catch(() => null);
		if (!blob) {
			uploading = false;
			return void (error = 'Couldn’t shrink that logo under 200 KB. Try a simpler image.');
		}
		const res = await api<{ key: string }>('/upload', {
			raw: blob,
			headers: { 'content-type': blob.type }
		});
		uploading = false;
		if (!res.ok) return void (error = res.message);
		logoKey = res.data.key;
		logoPreview = URL.createObjectURL(blob);
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = null;
		fixes = {};
		const res = await api<{ aiScore: number | null }>('/discover', {
			method: 'POST',
			body: { postId: build, tagline, description, repoUrl, liveUrl, logoKey }
		});
		busy = false;
		if (!res.ok) {
			error = res.message;
			const found = res.issues ?? (res.field ? [{ field: res.field, message: res.message }] : []);
			fixes = Object.fromEntries(found.map((i) => [i.field, i.message]));
			const first = found[0]?.field;
			if (first) document.getElementById(`listing-${first}`)?.focus();
			return;
		}
		const estimate = res.data.aiScore === null ? '' : ` AI estimate: ${res.data.aiScore}/10.`;
		toast(
			'success',
			(data.draft?.listed ? 'Listing updated.' : 'Your build is listed.') + estimate
		);
		await goto('/discover?period=new');
	}

	async function unlist() {
		if (!data.draft) return;
		const res = await api(`/discover/${data.draft.id}`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		toast('success', 'Listing removed.');
		await goto('/discover');
	}
</script>

<svelte:head><title>List a build · cleed.</title></svelte:head>

<div class="page">
	<h1>{data.draft?.listed ? 'Edit your listing' : 'List a build'}</h1>
	{#if !data.builds.length}
		<EmptyState title="No builds to list yet." text="Post a build first, then list it on Discover.">
			{#snippet action()}<Button href="/new?type=build">Post a build</Button>{/snippet}
		</EmptyState>
	{:else}
		<form class="form" onsubmit={save}>
			<Select
				label="Build"
				bind:value={build}
				options={[
					{ value: '', label: 'Pick a build' },
					...data.builds.map((b) => ({
						value: b.id,
						label: b.listed ? `${b.name} (listed)` : b.name
					}))
				]}
			/>
			<TextField
				id="listing-tagline"
				label={`Tagline (up to ${DISCOVER_TAGLINE_MAX} characters)`}
				error={fixes.tagline}
				bind:value={tagline}
			/>
			<TextField
				id="listing-description"
				label={`Description (up to ${DISCOVER_DESCRIPTION_MAX} characters)`}
				kind="multiline"
				error={fixes.description}
				bind:value={description}
			/>
			<TextField
				id="listing-repoUrl"
				label="Repo link"
				kind="url"
				placeholder="https://"
				error={fixes.repoUrl}
				bind:value={repoUrl}
			/>
			<TextField
				id="listing-liveUrl"
				label="Live link"
				kind="url"
				placeholder="https://"
				error={fixes.liveUrl}
				bind:value={liveUrl}
			/>
			{#if data.uploads}
				<div class="logo-field">
					{#if logoPreview}
						<img class="logo" src={logoPreview} alt="Logo preview" width="64" height="64" />
					{/if}
					<label class="file">
						<span>Logo (square, resized to {DISCOVER_LOGO_SIZE} px, under 200 KB)</span>
						<input
							type="file"
							accept="image/png,image/jpeg,image/webp"
							onchange={pickLogo}
							disabled={uploading}
						/>
					</label>
					{#if logoKey}
						<Button
							size="sm"
							variant="ghost"
							onclick={() => ((logoKey = null), (logoPreview = null))}
						>
							Remove logo
						</Button>
					{/if}
				</div>
			{:else}
				<p class="note">Logos can be added once image uploads are switched on.</p>
			{/if}
			<p class="note">
				Before your listing goes up, Cleed’s AI checks that the form is filled in properly and gives
				an estimate shown beside it. Upvotes decide the rank.
			</p>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<div class="actions">
				<Button
					variant="primary"
					type="submit"
					loading={busy}
					disabled={!build || uploading}
					needsNetwork
				>
					{data.draft?.listed ? 'Save listing' : 'List build'}
				</Button>
				{#if data.draft?.listed}
					<Button variant="danger" onclick={unlist}>Remove listing</Button>
				{/if}
			</div>
		</form>
		{#if data.draft?.listed}
			<section class="block" aria-labelledby="estimate-title">
				<h2 id="estimate-title">AI estimate</h2>
				{#if data.draft.aiScore !== null}
					<p><strong>{data.draft.aiScore}/10</strong> · {data.draft.aiReason}</p>
				{:else}
					<p class="note">No estimate: the AI couldn’t check the last save.</p>
				{/if}
			</section>
			<section class="block" aria-labelledby="badges-title">
				<h2 id="badges-title">README badges</h2>
				{#if badges.length}
					{#each badges as b (b.board)}
						<div class="badge">
							<h3>{b.label}</h3>
							<img src={b.image} alt={b.alt} height={b.height} />
							<CopyField label={`Markdown, ${b.label}`} value={b.markdown} multiline />
							<CopyField label={`HTML, ${b.label}`} value={b.html} multiline />
						</div>
					{/each}
				{:else}
					<p class="note">
						Hold a top 4 spot on This week or All time for 24 hours to earn a badge for your README.
						Listings need at least 3 upvotes to place.
					</p>
				{/if}
			</section>
		{/if}
	{/if}
</div>

<style>
	.page {
		display: grid;
		gap: var(--space-5);
		padding: var(--space-4) 0 var(--space-7);
		max-width: 40rem;
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.form {
		display: grid;
		gap: var(--space-4);
	}

	.logo-field {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}

	.logo {
		width: 64px;
		height: 64px;
		border-radius: var(--radius-card);
		object-fit: cover;
	}

	.file {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-secondary);
	}

	.file input {
		min-height: var(--tap);
	}

	.file input:focus-visible {
		outline: var(--focus-ring);
	}

	.block {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-5);
		border-top: 1px solid var(--rule);
	}

	.block p {
		margin: 0;
	}

	h2,
	h3 {
		margin: 0;
		font-family: var(--font-heading);
	}

	h2 {
		font-size: var(--text-section);
	}

	h3 {
		font-size: var(--text-body);
	}

	.badge {
		display: grid;
		gap: var(--space-2);
		justify-items: start;
	}

	.badge :global(.copy) {
		justify-self: stretch;
	}

	.note,
	.error {
		margin: 0;
		font-size: var(--text-secondary);
		color: var(--muted);
	}

	.error {
		color: var(--danger-text);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}
</style>
