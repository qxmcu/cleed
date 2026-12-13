<!--
  Create community (build-spec › Create community): name and address, one-liner, description,
  category, banner (colour and motif), up to 10 rules (reorder with Move up / Move down), allowed
  flairs and post types, Mature allowed, a preview, then the Moderator Agreement (Legal
  checkpoint 12, unticked, recorded with its version). States: not eligible, submitting, error.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { ArrowDown, ArrowUp, Check, Trash2 } from '@lucide/svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Select from '#lib/components/Select.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import CommunityCard from '#lib/components/CommunityCard.svelte';
	import { api } from '#lib/client/api.ts';
	import { FLAIRS } from '#lib/shared/catalog.ts';
	import {
		BANNER_COLORS,
		BANNER_MOTIFS,
		COMMUNITY_CATEGORIES,
		DESCRIPTION_MAX,
		NAME_MAX,
		ONE_LINER_MAX,
		RULES_MAX,
		communitySlug,
		type BannerColor
	} from '#lib/shared/communities.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let name = $state('');
	let slug = $state('');
	let autoSlug = '';
	let oneLiner = $state('');
	let description = $state('');
	let category = $state('');
	let color = $state<BannerColor>('terracotta');
	let motif = $state<string>('leaf');
	let rules = $state<{ title: string; text: string }[]>([]);
	let flairOn = $state<Record<string, boolean>>(
		Object.fromEntries(FLAIRS.map((f) => [f.id, false]))
	);
	let typeOn = $state<Record<string, boolean>>(
		Object.fromEntries(['post', 'discussion', 'devlog', 'build'].map((t) => [t, false]))
	);
	const flairs = $derived(Object.keys(flairOn).filter((k) => flairOn[k]));
	const types = $derived(Object.keys(typeOn).filter((k) => typeOn[k]));
	let mature = $state(false);
	let privateCommunity = $state(false);
	let agreed = $state(false);
	let step = $state<'edit' | 'preview'>('edit');
	let busy = $state(false);
	let error = $state<string | null>(null);

	// The address follows the name until someone edits it by hand.
	$effect(() => {
		const next = communitySlug(name);
		untrack(() => {
			if (slug === autoSlug) slug = next;
		});
		autoSlug = next;
	});

	const TYPES = [
		{ id: 'post', label: 'Posts' },
		{ id: 'discussion', label: 'Discussions' },
		{ id: 'devlog', label: 'Devlogs' },
		{ id: 'build', label: 'Builds' }
	];
	function move(i: number, d: -1 | 1) {
		const j = i + d;
		if (j < 0 || j >= rules.length) return;
		const next = [...rules];
		[next[i], next[j]] = [next[j]!, next[i]!];
		rules = next;
	}

	async function create() {
		busy = true;
		error = null;
		const res = await api<{ url: string }>('/communities', {
			body: {
				name,
				slug,
				oneLiner,
				description,
				category,
				banner: { color, motif },
				rules,
				flairs,
				types,
				mature: data.adult && mature,
				visibility: privateCommunity ? 'private' : 'public',
				moderatorAgreement: agreed
			}
		});
		busy = false;
		if (!res.ok) {
			error = res.message;
			step = 'edit';
			return;
		}
		void goto(res.data.url);
	}
</script>

<svelte:head>
	<title>Create a community · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<section class="create" aria-labelledby="create-h">
	<h1 id="create-h">Create a community</h1>
	{#if !data.eligibility.ok}
		<EmptyState
			illustration="glass-box"
			title="You can’t create a community yet"
			text={data.eligibility.reason ?? ''}
		>
			{#snippet action()}<Button href="/c">Browse communities</Button>{/snippet}
		</EmptyState>
	{:else if step === 'edit'}
		<form
			class="form"
			onsubmit={(e) => {
				e.preventDefault();
				step = 'preview';
			}}
		>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<TextField
				label="Name"
				bind:value={name}
				maxlength={NAME_MAX}
				required
				hint="3–21 characters, unique."
			/>
			<TextField
				label="Address"
				bind:value={slug}
				maxlength={NAME_MAX}
				required
				hint="cleed/c/{slug || '…'}"
			/>
			<TextField label="One-liner" bind:value={oneLiner} maxlength={ONE_LINER_MAX} required />
			<TextField
				label="Description"
				kind="multiline"
				rows={4}
				bind:value={description}
				maxlength={DESCRIPTION_MAX}
			/>
			<Select
				label="Category"
				options={[
					{ value: '', label: 'Pick one' },
					...COMMUNITY_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))
				]}
				bind:value={category}
			/>
			<fieldset>
				<legend>Banner colour</legend>
				<div class="swatches">
					{#each BANNER_COLORS as c (c)}
						<button
							type="button"
							class="swatch tone-{c}"
							aria-pressed={color === c}
							aria-label={c}
							onclick={() => (color = c)}
						>
							{#if color === c}<Check size={20} strokeWidth={2} aria-hidden="true" />{/if}
						</button>
					{/each}
				</div>
			</fieldset>
			<Select
				label="Banner motif"
				options={BANNER_MOTIFS.map((m) => ({ value: m, label: m[0]!.toUpperCase() + m.slice(1) }))}
				bind:value={motif}
			/>

			<fieldset class="rules">
				<legend>Rules (up to {RULES_MAX})</legend>
				{#each rules as r, i (i)}
					<div class="rule">
						<TextField label="Rule {i + 1} title" bind:value={r.title} maxlength={100} />
						<TextField
							label="Rule {i + 1} explanation"
							kind="multiline"
							rows={2}
							bind:value={r.text}
							maxlength={1000}
						/>
						<div class="rule-actions">
							<Button size="sm" variant="ghost" disabled={i === 0} onclick={() => move(i, -1)}>
								{#snippet icon()}<ArrowUp
										size={16}
										strokeWidth={1.5}
										aria-hidden="true"
									/>{/snippet}
								Move up
							</Button>
							<Button
								size="sm"
								variant="ghost"
								disabled={i === rules.length - 1}
								onclick={() => move(i, 1)}
							>
								{#snippet icon()}<ArrowDown
										size={16}
										strokeWidth={1.5}
										aria-hidden="true"
									/>{/snippet}
								Move down
							</Button>
							<Button
								size="sm"
								variant="ghost"
								onclick={() => (rules = rules.filter((_, j) => j !== i))}
							>
								{#snippet icon()}<Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
								Remove
							</Button>
						</div>
					</div>
				{/each}
				{#if rules.length < RULES_MAX}
					<Button size="sm" onclick={() => (rules = [...rules, { title: '', text: '' }])}>
						Add a rule
					</Button>
				{/if}
			</fieldset>

			<fieldset>
				<legend>Allowed flairs (none ticked = all)</legend>
				<div class="checks">
					{#each FLAIRS as f (f.id)}
						<Checkbox bind:checked={flairOn[f.id]}>{f.label}</Checkbox>
					{/each}
				</div>
			</fieldset>
			<fieldset>
				<legend>Allowed post types (none ticked = all)</legend>
				<div class="checks">
					{#each TYPES as t (t.id)}
						<Checkbox bind:checked={typeOn[t.id]}>{t.label}</Checkbox>
					{/each}
				</div>
			</fieldset>
			{#if data.adult}
				<Toggle bind:checked={mature} description="Mature posts stay hidden from under-18s.">
					Allow Mature posts
				</Toggle>
			{/if}
			<Toggle
				bind:checked={privateCommunity}
				description="Invite-only. Hidden from the directory and search, and posts stay inside the community."
			>
				Private community
			</Toggle>
			<Button type="submit" variant="primary">Preview</Button>
		</form>
	{:else}
		<div class="preview">
			<h2>Preview</h2>
			<CommunityCard
				community={{
					slug,
					name,
					oneLiner,
					memberCount: 1,
					postsThisWeek: 0,
					joined: true,
					banner: { color }
				}}
				signedIn={false}
			/>
			{#if rules.length}
				<ol class="rule-list">
					{#each rules as r, i (i)}<li><strong>{r.title}</strong> {r.text}</li>{/each}
				</ol>
			{/if}
			<div class="agree">
				<Checkbox bind:checked={agreed}>I accept the Moderator Agreement (v1.0)</Checkbox>
				<p class="notice">
					You’ll moderate this community under Cleed’s rules. Cleed has the final say and handles
					legal complaints. <a href="/legal/moderators" target="_blank">
						Read the Moderator Agreement
					</a>
				</p>
			</div>
			<div class="row">
				<Button onclick={() => (step = 'edit')}>Back to edit</Button>
				<Button variant="primary" disabled={!agreed} loading={busy} onclick={create}>
					Create community
				</Button>
			</div>
		</div>
	{/if}
</section>

<style>
	.create,
	.form,
	.preview {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	.create {
		max-width: 640px;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	fieldset {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: var(--space-2);
		font-weight: 600;
	}

	.swatches,
	.checks,
	.rule-actions,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.swatch {
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-full);
		cursor: pointer;
		display: grid;
		place-items: center;
		color: var(--on-terracotta);
	}

	.tone-terracotta {
		background: var(--terracotta);
	}

	.tone-ochre {
		background: var(--ochre);
	}

	.tone-olive {
		background: var(--olive);
	}

	.tone-dusty-blue {
		background: var(--dusty-blue);
	}

	.tone-clay {
		background: var(--clay);
	}

	.rule {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.rule-list {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding-left: var(--space-5);
	}

	.agree {
		display: grid;
		gap: var(--space-2);
	}

	.notice {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.notice a {
		color: var(--dusty-blue-text);
	}

	.error {
		margin: 0;
		color: var(--clay-text);
	}
</style>
