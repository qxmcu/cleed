<!--
  Settings › Profile (build-spec › Screens: settings; Career profile › Editing). Each field saves
  on its own with a "Saved" tick. Career: + Add per section, Edit, Delete (confirm, then Undo for
  8 seconds), reorder, header picks, master and per-section toggles, LinkedIn import.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { ArrowDown, ArrowUp, Check, Pencil, Trash2 } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Select from '#lib/components/Select.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import EntryForm from '#lib/components/profile/EntryForm.svelte';
	import LinkedInImport from '#lib/components/profile/LinkedInImport.svelte';
	import AvatarField from '#lib/components/settings/AvatarField.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import {
		MAX_SKILLS,
		SECTION_LABELS,
		durationLabel,
		type CareerKind,
		type Visibility
	} from '#lib/shared/career.ts';
	import type { CareerEntryView } from '#lib/server/content/career.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// ── Profile fields ──
	type Fields = {
		displayName: string;
		handle: string;
		oneLiner: string;
		bio: string;
		city: string;
	};
	const fromServer = (): Fields => ({
		displayName: data.profile.displayName,
		handle: data.profile.handle,
		oneLiner: data.profile.oneLiner,
		bio: data.profile.bio,
		city: data.profile.city
	});
	let f = $state<Fields>(untrack(fromServer));
	let links = $state<{ kind: string; url: string }[]>(
		untrack(() => data.profile.links.map((l) => ({ ...l })))
	);
	let openTo = $state<string[]>(untrack(() => [...data.profile.openTo]));
	// What the server last said. When the page data reloads (after any save), a field only takes
	// the new server value if it has no unsaved edits, so saving one field never wipes another.
	let last = {
		fields: untrack(fromServer),
		links: untrack(() => JSON.stringify(data.profile.links)),
		openTo: untrack(() => JSON.stringify(data.profile.openTo))
	};
	$effect.pre(() => {
		const next = fromServer();
		const nextLinks = JSON.stringify(data.profile.links);
		const nextOpen = JSON.stringify(data.profile.openTo);
		untrack(() => {
			for (const key of Object.keys(next) as (keyof Fields)[])
				if (f[key] === last.fields[key]) f[key] = next[key];
			if (JSON.stringify(links) === last.links) links = JSON.parse(nextLinks);
			if (JSON.stringify(openTo) === last.openTo) openTo = JSON.parse(nextOpen);
		});
		last = { fields: next, links: nextLinks, openTo: nextOpen };
	});
	let saved = $state<Record<string, boolean>>({});
	let errors = $state<Record<string, string | undefined>>({});
	async function saveField(key: string, value: unknown, original: unknown) {
		if (JSON.stringify(value) === JSON.stringify(original)) return;
		errors[key] = undefined;
		const res = await api('/me/profile', { method: 'PATCH', body: { [key]: value } });
		if (!res.ok) return void (errors[key] = res.message);
		saved[key] = true;
		setTimeout(() => (saved[key] = false), 2000);
		await invalidateAll();
	}
	const LINK_KINDS = [
		['website', 'Website'],
		['github', 'GitHub'],
		['x', 'X'],
		['linkedin', 'LinkedIn'],
		['behance', 'Behance'],
		['dribbble', 'Dribbble'],
		['itchio', 'itch.io'],
		['youtube', 'YouTube']
	].map(([value, label]) => ({ value: value!, label: label! }));
	const handleLocked = $derived(
		!!data.profile.handleChangedAt && Date.now() - data.profile.handleChangedAt < 30 * 86_400_000
	);

	// ── Career ──
	const ORDER: CareerKind[] = [
		'experience',
		'education',
		'certification',
		'skill',
		'award',
		'volunteering',
		'language',
		'course'
	];
	const entries = $derived(data.career.entries);
	const byKind = (k: CareerKind) => entries.filter((e) => e.kind === k);
	const defaultVisibility: Visibility = $derived(data.teen ? 'members' : 'public');
	const associations = $derived(
		entries
			.filter((e) => e.kind === 'experience' || e.kind === 'education')
			.map((e) => ({
				id: e.id,
				label:
					e.kind === 'education' ? (e.organisation ?? '') : `${e.title} · ${e.organisation ?? ''}`
			}))
	);
	let formOpen = $state(false);
	let formKind = $state<CareerKind>('experience');
	let formEntry = $state<CareerEntryView | null>(null);
	let formKey = $state(0);
	function openForm(kind: CareerKind, entry: CareerEntryView | null = null) {
		if (!entry && kind === 'skill' && byKind('skill').length >= MAX_SKILLS)
			return void toast('error', `You can add up to ${MAX_SKILLS} skills`);
		formKind = kind;
		formEntry = entry;
		formKey++;
		formOpen = true;
	}

	let confirmDelete = $state<CareerEntryView | null>(null);
	let deleteOpen = $state(false);
	async function doDelete() {
		const e = confirmDelete;
		if (!e) return;
		const res = await api(`/me/career/${e.id}`, { method: 'DELETE' });
		deleteOpen = false;
		if (!res.ok) return void toast('error', res.message);
		await invalidateAll();
		toast('undo', 'Entry deleted', () => void restore(e));
	}
	async function restore(e: CareerEntryView) {
		const res = await api('/me/career', {
			body: {
				kind: e.kind,
				title: e.title,
				organisation: e.organisation,
				start: e.start,
				end: e.end,
				current: e.current,
				description: e.description,
				visibility: e.visibility,
				details: e.details,
				builds: e.builds.map((b) => b.id)
			}
		});
		if (!res.ok) toast('error', res.message);
		await invalidateAll();
	}
	async function move(kind: CareerKind, from: number, to: number) {
		const list = byKind(kind).map((e) => e.id);
		if (to < 0 || to >= list.length) return;
		const [x] = list.splice(from, 1);
		list.splice(to, 0, x!);
		const res = await api('/me/career/order', { method: 'PUT', body: { kind, ids: list } });
		if (!res.ok) toast('error', res.message);
		await invalidateAll();
	}

	let show = $state(true);
	let hiddenSections = $state<CareerKind[]>([]);
	let headerExperience = $state('');
	let headerEducation = $state('');
	$effect.pre(() => {
		show = data.career.settings.show;
		hiddenSections = [...data.career.settings.hiddenSections];
		headerExperience = entries.find((e) => e.kind === 'experience' && e.showInHeader)?.id ?? '';
		headerEducation = entries.find((e) => e.kind === 'education' && e.showInHeader)?.id ?? '';
	});
	async function settings(body: Record<string, unknown>) {
		const res = await api('/me/career/settings', { method: 'PUT', body });
		if (!res.ok) toast('error', res.message);
		else toast('success', 'Saved');
		await invalidateAll();
	}
	const currentOf = (k: CareerKind) => [
		{ value: '', label: 'None' },
		...byKind(k)
			.filter((e) => e.current)
			.map((e) => ({
				value: e.id,
				label: k === 'education' ? (e.organisation ?? '') : `${e.title} at ${e.organisation ?? ''}`
			}))
	];

	let importOpen = $state(false);

	// ── Work-email verification ──
	let verifyOpen = $state(false);
	let verifyEntry = $state<CareerEntryView | null>(null);
	let email = $state('');
	let code = $state('');
	let sent = $state<string | null>(null);
	let verifyError = $state<string | null>(null);
	let verifying = $state(false);
	function openVerify(e: CareerEntryView) {
		verifyEntry = e;
		email = '';
		code = '';
		sent = null;
		verifyError = null;
		verifyOpen = true;
	}
	async function verifyStep() {
		if (!verifyEntry) return;
		verifying = true;
		verifyError = null;
		const res = sent
			? await api<{ verifiedDomain: string }>(`/me/career/${verifyEntry.id}/verify/confirm`, {
					body: { code }
				})
			: await api<{ domain: string }>(`/me/career/${verifyEntry.id}/verify`, { body: { email } });
		verifying = false;
		if (!res.ok) return void (verifyError = res.message);
		if (!sent) sent = (res.data as { domain: string }).domain;
		else {
			verifyOpen = false;
			toast('success', `Verified at ${(res.data as { verifiedDomain: string }).verifiedDomain}`);
			await invalidateAll();
		}
	}
</script>

<svelte:head><title>Profile · Settings · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Profile</h2>
	<p class="muted"><a href="/@{data.profile.handle}">View your profile</a></p>

	{#snippet tick(key: string)}
		{#if saved[key]}<span class="tick" role="status">
				<Check size={14} strokeWidth={1.5} aria-hidden="true" /> Saved
			</span>{/if}
	{/snippet}

	{#if data.uploads}
		<AvatarField name={data.profile.displayName} src={data.profile.avatarUrl} />
	{/if}

	<div class="fields">
		<div class="field">
			<TextField
				label="Display name"
				bind:value={f.displayName}
				maxlength={50}
				error={errors.displayName}
			/>
			<span class="after">
				<Button
					size="sm"
					variant="ghost"
					onclick={() => saveField('displayName', f.displayName, data.profile.displayName)}
				>
					Save
				</Button>{@render tick('displayName')}
			</span>
		</div>
		<div class="field">
			<TextField
				label="Handle"
				bind:value={f.handle}
				maxlength={20}
				disabled={handleLocked}
				hint={handleLocked
					? 'You can change your handle once every 30 days.'
					: 'Your old handle redirects here for 30 days.'}
				error={errors.handle}
			/>
			<span class="after">
				<Button
					size="sm"
					variant="ghost"
					disabled={handleLocked}
					onclick={() => saveField('handle', f.handle, data.profile.handle)}
				>
					Save
				</Button>{@render tick('handle')}
			</span>
		</div>
		<div class="field">
			<TextField label="One-liner" bind:value={f.oneLiner} maxlength={80} error={errors.oneLiner} />
			<span class="after">
				<Button
					size="sm"
					variant="ghost"
					onclick={() => saveField('oneLiner', f.oneLiner || null, data.profile.oneLiner || null)}
				>
					Save
				</Button>{@render tick('oneLiner')}
			</span>
		</div>
		<div class="field">
			<TextField
				label="Bio"
				kind="multiline"
				rows={4}
				bind:value={f.bio}
				maxlength={500}
				error={errors.bio}
			/>
			<span class="after">
				<Button
					size="sm"
					variant="ghost"
					onclick={() => saveField('bio', f.bio || null, data.profile.bio || null)}
				>
					Save
				</Button>{@render tick('bio')}
			</span>
		</div>
		<div class="field">
			<TextField label="City" bind:value={f.city} maxlength={60} error={errors.city} />
			<span class="after">
				<Button
					size="sm"
					variant="ghost"
					onclick={() => saveField('city', f.city || null, data.profile.city || null)}
				>
					Save
				</Button>{@render tick('city')}
			</span>
		</div>

		<fieldset>
			<legend>Links (up to 8)</legend>
			{#each links as l, i (i)}
				<div class="link-row">
					<Select label="Link {i + 1} type" hideLabel options={LINK_KINDS} bind:value={l.kind} />
					<TextField
						label="Link {i + 1} URL"
						hideLabel
						kind="url"
						placeholder="https://"
						bind:value={l.url}
					/>
					<button
						type="button"
						class="icon"
						aria-label="Remove link {i + 1}"
						onclick={() => (links = links.filter((_, j) => j !== i))}
					>
						<Trash2 size={18} strokeWidth={1.5} />
					</button>
				</div>
			{/each}
			<div class="after">
				{#if links.length < 8}
					<Button
						size="sm"
						variant="ghost"
						onclick={() => (links = [...links, { kind: 'website', url: '' }])}
					>
						Add link
					</Button>
				{/if}
				<Button
					size="sm"
					onclick={() =>
						saveField(
							'links',
							links.filter((l) => l.url.trim()),
							data.profile.links
						)}
				>
					Save links
				</Button>
				{@render tick('links')}
			</div>
			{#if errors.links}<p class="error" role="alert">{errors.links}</p>{/if}
		</fieldset>

		<fieldset>
			<legend>Open to</legend>
			{#each [['collabs', 'Collabs'], ['work', 'Work']] as [id, label] (id)}
				<Toggle
					checked={openTo.includes(id!)}
					onchange={(on) => {
						openTo = on ? [...openTo, id!] : openTo.filter((x) => x !== id);
						void saveField('openTo', openTo, data.profile.openTo);
					}}
				>
					{label}
				</Toggle>
			{/each}
			{@render tick('openTo')}
		</fieldset>
		<p class="muted">Accent colour, motif and side blocks are under Customise on your profile.</p>
	</div>

	<section class="career" id="career" aria-labelledby="career-h">
		<div class="row">
			<h2 id="career-h">Career</h2>
			<Button size="sm" onclick={() => (importOpen = true)}>Import from LinkedIn</Button>
		</div>
		<p class="muted">All sections are optional. Each entry has its own visibility.</p>
		<Toggle bind:checked={show} onchange={(on) => settings({ show: on })}>
			Show my career section
		</Toggle>
		<div class="grid2">
			<Select
				label="Show in my profile header: current job"
				options={currentOf('experience')}
				bind:value={headerExperience}
			/>
			<Select
				label="Show in my profile header: current school"
				options={currentOf('education')}
				bind:value={headerEducation}
			/>
		</div>
		<Button
			size="sm"
			variant="ghost"
			onclick={() =>
				settings({
					headerExperience: headerExperience || null,
					headerEducation: headerEducation || null
				})}
		>
			Save header picks
		</Button>

		{#each ORDER as kind (kind)}
			<section class="section" aria-labelledby="sec-{kind}">
				<div class="row">
					<h3 id="sec-{kind}">
						{SECTION_LABELS[kind]}{kind === 'skill'
							? ` (${byKind('skill').length} of ${MAX_SKILLS})`
							: ''}
					</h3>
					<Button size="sm" variant="ghost" onclick={() => openForm(kind)}>+ Add</Button>
				</div>
				<Toggle
					checked={!hiddenSections.includes(kind)}
					onchange={(on) => {
						hiddenSections = on
							? hiddenSections.filter((k) => k !== kind)
							: [...hiddenSections, kind];
						void settings({ hiddenSections });
					}}
				>
					Show this section
				</Toggle>
				{#if byKind(kind).length}
					<ol class="entries">
						{#each byKind(kind) as e, i (e.id)}
							<li>
								<div class="text">
									<strong>{e.kind === 'education' ? e.organisation : e.title}</strong>
									<span class="muted">
										{[
											e.kind === 'education' ? e.details.degree : e.organisation,
											durationLabel(e.start, e.end, e.current)
										]
											.filter(Boolean)
											.join(' · ')}
										· {e.visibility === 'public'
											? 'Public'
											: e.visibility === 'members'
												? 'Members only'
												: 'Only me'}
										{e.verifiedDomain ? `· Verified at ${e.verifiedDomain}` : ''}
									</span>
								</div>
								<div class="tools">
									<button
										type="button"
										class="icon"
										aria-label="Move up"
										disabled={i === 0}
										onclick={() => move(kind, i, i - 1)}
									>
										<ArrowUp size={18} strokeWidth={1.5} />
									</button>
									<button
										type="button"
										class="icon"
										aria-label="Move down"
										disabled={i === byKind(kind).length - 1}
										onclick={() => move(kind, i, i + 1)}
									>
										<ArrowDown size={18} strokeWidth={1.5} />
									</button>
									<button
										type="button"
										class="icon"
										aria-label="Edit {e.title}"
										onclick={() => openForm(kind, e)}
									>
										<Pencil size={18} strokeWidth={1.5} />
									</button>
									<button
										type="button"
										class="icon"
										aria-label="Delete {e.title}"
										onclick={() => ((confirmDelete = e), (deleteOpen = true))}
									>
										<Trash2 size={18} strokeWidth={1.5} />
									</button>
									{#if data.canVerify && e.kind === 'experience' && e.current && !e.verifiedDomain}
										<Button size="sm" variant="ghost" onclick={() => openVerify(e)}>
											Verify work email
										</Button>
									{/if}
								</div>
							</li>
						{/each}
					</ol>
				{/if}
			</section>
		{/each}
	</section>
</section>

{#key formKey}
	<EntryForm
		bind:open={formOpen}
		kind={formKind}
		entry={formEntry}
		builds={data.builds}
		{associations}
		{defaultVisibility}
		onsaved={async () => {
			toast('success', 'Saved');
			await invalidateAll();
		}}
	/>
{/key}

<LinkedInImport
	bind:open={importOpen}
	existing={entries}
	{defaultVisibility}
	onsaved={async (n) => {
		toast('success', `${n} ${n === 1 ? 'entry' : 'entries'} imported`);
		await invalidateAll();
	}}
/>

<Dialog
	bind:open={deleteOpen}
	title="Delete this entry?"
	variant="danger"
	confirmLabel="Delete"
	onconfirm={doDelete}
>
	<p>It disappears from your profile. You can undo for 8 seconds.</p>
</Dialog>

<Dialog
	bind:open={verifyOpen}
	title="Verify your work email"
	variant="confirm"
	confirmLabel={sent ? 'Verify' : 'Send code'}
	submitting={verifying}
	error={verifyError}
	onconfirm={verifyStep}
>
	<div class="fields">
		{#if !sent}
			<p>
				Enter your email at {verifyEntry?.organisation ?? 'the company'}'s domain. Free email
				addresses can't verify a workplace.
			</p>
			<TextField label="Work email" kind="email" bind:value={email} />
			<p class="muted">
				Cleed keeps only the domain, the date and a scrambled copy of the email. The badge lasts 12
				months.
			</p>
		{:else}
			<p>We sent a 6-digit code to your address at {sent}.</p>
			<TextField label="Code" bind:value={code} maxlength={6} />
		{/if}
	</div>
</Dialog>

<style>
	.page,
	.fields,
	.career,
	.section {
		display: grid;
		gap: var(--space-3);
		min-width: 0;
	}

	.page {
		gap: var(--space-5);
		max-width: var(--max-form);
	}

	h2,
	h3 {
		margin: 0;
		font-family: var(--font-heading);
	}

	h3 {
		font-size: var(--text-body);
		font-family: var(--font-body);
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.error {
		color: var(--clay-text);
		font-size: var(--text-secondary);
	}

	.field {
		display: grid;
		gap: var(--space-1);
	}

	.after,
	.row,
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.row {
		justify-content: space-between;
	}

	.tick {
		display: inline-flex;
		gap: var(--space-1);
		align-items: center;
		color: var(--olive-text);
		font-size: var(--text-secondary);
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: var(--space-2);
	}

	legend {
		margin-bottom: var(--space-2);
		font-weight: 600;
	}

	.link-row {
		display: grid;
		grid-template-columns: 7rem 1fr var(--tap);
		gap: var(--space-2);
		align-items: center;
	}

	.grid2 {
		display: grid;
		gap: var(--space-3);
	}

	.section {
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.entries {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	.entries li {
		display: grid;
		gap: var(--space-1);
	}

	.text {
		display: grid;
		gap: 2px;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.icon {
		display: inline-grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--paper);
		cursor: pointer;
	}

	.icon:hover {
		background: var(--hover);
	}

	.icon:active {
		background: var(--pressed);
	}

	.icon:disabled {
		color: var(--muted);
		cursor: default;
	}

	@media (width >= 768px) {
		.grid2 {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
