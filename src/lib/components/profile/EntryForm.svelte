<!--
  Add or edit one career entry (build-spec › Career profile › Editing). Full-screen sheet on
  phones, dialog on desktop (Dialog handles both). Month + year pickers; end can't be before
  start; current entries have no end date; URLs must be https. Drafts autosave on the device.
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import Checkbox from '../Checkbox.svelte';
	import Dialog from '../Dialog.svelte';
	import Select from '../Select.svelte';
	import TagInput from '../TagInput.svelte';
	import TextField from '../TextField.svelte';
	import Toggle from '../Toggle.svelte';
	import { api } from '#lib/client/api.ts';
	import {
		CAUSES,
		EMPLOYMENT_TYPES,
		LOCATION_TYPES,
		PROFICIENCIES,
		SECTION_LABELS,
		SKILL_LEVELS,
		VISIBILITIES,
		type CareerDetails,
		type CareerKind,
		type Visibility
	} from '#lib/shared/career.ts';
	import type { CareerEntryView } from '#lib/server/content/career.ts';

	type Props = {
		open?: boolean;
		kind: CareerKind;
		entry?: CareerEntryView | null;
		builds: { id: string; name: string }[];
		associations: { id: string; label: string }[];
		defaultVisibility: Visibility;
		onsaved: () => void;
	};
	let {
		open = $bindable(false),
		kind,
		entry = null,
		builds,
		associations,
		defaultVisibility,
		onsaved
	}: Props = $props();

	type Draft = {
		title: string;
		organisation: string;
		startMonth: string;
		startYear: string;
		endMonth: string;
		endYear: string;
		current: boolean;
		description: string;
		visibility: Visibility;
		details: Required<CareerDetails>;
		builds: string[];
	};
	const draftKey = untrack(() => `cleed:career:${entry?.id ?? `new:${kind}`}`);
	const split = (ym: string | null) => (ym ? ym.split('-') : ['', '']) as [string, string];
	// Bindable controls need concrete values, including when a stored entry omits optional fields.
	function draftDetails(details: CareerDetails = {}): Draft['details'] {
		return {
			employmentType: details.employmentType ?? '',
			location: details.location ?? '',
			locationType: details.locationType ?? '',
			skills: details.skills ?? [],
			mediaLinks: [...(details.mediaLinks ?? []), '', '', ''].slice(0, 3),
			degree: details.degree ?? '',
			field: details.field ?? '',
			grade: details.grade ?? '',
			activities: details.activities ?? '',
			noExpiry: details.noExpiry ?? false,
			credentialId: details.credentialId ?? '',
			credentialUrl: details.credentialUrl ?? '',
			cause: details.cause ?? '',
			associatedWith: details.associatedWith ?? '',
			proficiency: details.proficiency ?? '',
			level: details.level ?? '',
			number: details.number ?? ''
		};
	}

	function fromEntry(): Draft {
		const [sy, sm] = split(entry?.start ?? null);
		const [ey, em] = split(entry?.end ?? null);
		return {
			title: entry?.title ?? '',
			organisation: entry?.organisation ?? '',
			startMonth: sm,
			startYear: sy,
			endMonth: em,
			endYear: ey,
			current: entry?.current ?? false,
			description: entry?.description ?? '',
			visibility: entry?.visibility ?? defaultVisibility,
			details: draftDetails(entry?.details),
			builds: entry?.builds.map((b) => b.id) ?? []
		};
	}
	let d = $state<Draft>(untrack(fromEntry));
	let error = $state<string | null>(null);
	let saving = $state(false);
	let suggestions = $state<string[]>([]);

	onMount(() => {
		try {
			const raw = localStorage.getItem(draftKey);
			if (raw) {
				const stored = JSON.parse(raw) as Draft;
				d = { ...stored, details: draftDetails(stored.details) };
			}
		} catch {
			localStorage.removeItem(draftKey);
		}
		const t = setInterval(() => {
			try {
				localStorage.setItem(draftKey, JSON.stringify(d));
			} catch {
				/* storage blocked: the form still works */
			}
		}, 3000);
		return () => clearInterval(t);
	});

	let suggestTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const q = d.organisation.trim();
		clearTimeout(suggestTimer);
		if (q.length < 2 || kind === 'skill' || kind === 'language') return;
		suggestTimer = setTimeout(async () => {
			const res = await api<{ items: string[] }>(
				`/suggest/organisations?q=${encodeURIComponent(q)}`
			);
			suggestions = res.ok ? res.data.items.filter((s) => s !== q) : [];
		}, 300);
		return () => clearTimeout(suggestTimer);
	});

	const MONTHS = [
		['', 'Month'],
		...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(
			(m, i) => [String(i + 1).padStart(2, '0'), m]
		)
	].map(([value, label]) => ({ value: value!, label: label! }));
	const thisYear = new Date().getFullYear();
	const YEARS = [
		{ value: '', label: 'Year' },
		...Array.from({ length: 70 }, (_, i) => String(thisYear + 6 - i)).map((y) => ({
			value: y,
			label: y
		}))
	];
	const opts = (list: readonly (readonly [string, string])[], none = 'Not set') => [
		{ value: '', label: none },
		...list.map(([value, label]) => ({ value, label }))
	];

	const hasDates = $derived(kind !== 'skill' && kind !== 'language' && kind !== 'course');
	const yearOnly = $derived(kind === 'education');
	const currentLabel = $derived(
		kind === 'education'
			? 'Currently studying'
			: kind === 'experience'
				? 'I currently work here'
				: 'Ongoing'
	);
	const titleLabel = $derived({
		experience: 'Title',
		education: 'Degree (e.g. B.Tech, Class XII)',
		certification: 'Name',
		volunteering: 'Role',
		award: 'Title',
		language: 'Language',
		skill: 'Skill',
		course: 'Course name'
	} satisfies Record<CareerKind, string>);
	const orgLabel = $derived({
		experience: 'Organisation',
		education: 'School',
		certification: 'Issuing organisation',
		volunteering: 'Organisation',
		award: 'Issuer'
	} as Partial<Record<CareerKind, string>>);

	const ym = (y: string, m: string) => (y ? `${y}-${yearOnly ? m || '01' : m}` : null);
	async function save() {
		error = null;
		const start = ym(d.startYear, d.startMonth);
		const end = d.current ? null : ym(d.endYear, d.endMonth);
		if ((d.startYear && !yearOnly && !d.startMonth) || (d.endYear && !yearOnly && !d.endMonth))
			return void (error = 'Pick a month and a year.');
		if (start && end && end < start) return void (error = "The end can't be before the start.");
		const details: CareerDetails = { ...d.details };
		details.mediaLinks = d.details.mediaLinks.filter((l) => l.trim());
		if (!details.skills?.length) delete details.skills;
		if (!details.mediaLinks.length) delete details.mediaLinks;
		if (!details.associatedWith) delete details.associatedWith;
		const body = {
			kind,
			title: d.title,
			organisation: d.organisation || null,
			start: hasDates ? start : null,
			end: hasDates ? end : null,
			current: hasDates && d.current,
			description: d.description || null,
			visibility: d.visibility,
			details,
			builds: d.builds
		};
		saving = true;
		const res = entry
			? await api(`/me/career/${entry.id}`, { method: 'PATCH', body })
			: await api('/me/career', { body });
		saving = false;
		if (!res.ok) return void (error = res.message);
		localStorage.removeItem(draftKey);
		open = false;
		onsaved();
	}
</script>

<Dialog
	bind:open
	title="{entry ? 'Edit' : 'Add'} · {SECTION_LABELS[kind]}"
	variant="confirm"
	confirmLabel="Save"
	submitting={saving}
	{error}
	size="lg"
	onconfirm={save}
>
	<div class="form">
		{#if kind === 'education'}
			<TextField label="School" bind:value={d.organisation} required maxlength={120} />
			{@render suggest()}
			<TextField
				label="Degree (e.g. B.Tech, Class XII)"
				bind:value={d.details.degree}
				maxlength={80}
			/>
			<TextField label="Field of study" bind:value={d.details.field} maxlength={80} />
		{:else}
			<TextField label={titleLabel[kind]} bind:value={d.title} required maxlength={120} />
			{#if orgLabel[kind]}
				<TextField
					label={orgLabel[kind]!}
					bind:value={d.organisation}
					required={kind !== 'award'}
					maxlength={120}
				/>
				{@render suggest()}
			{/if}
		{/if}

		{#if kind === 'experience'}
			<Select
				label="Employment type"
				options={opts(EMPLOYMENT_TYPES)}
				bind:value={d.details.employmentType}
			/>
			<TextField label="Location" bind:value={d.details.location} maxlength={80} />
			<Select
				label="Location type"
				options={opts(LOCATION_TYPES)}
				bind:value={d.details.locationType}
			/>
		{:else if kind === 'volunteering'}
			<Select label="Cause" options={opts(CAUSES)} bind:value={d.details.cause} />
		{:else if kind === 'language'}
			<Select
				label="Proficiency"
				options={opts(PROFICIENCIES)}
				bind:value={d.details.proficiency}
			/>
		{:else if kind === 'skill'}
			<Select label="Level (optional)" options={opts(SKILL_LEVELS)} bind:value={d.details.level} />
		{:else if kind === 'course'}
			<TextField label="Number" bind:value={d.details.number} maxlength={40} />
		{/if}
		{#if (kind === 'award' || kind === 'course') && associations.length}
			<Select
				label="Associated with"
				options={[
					{ value: '', label: 'Nothing' },
					...associations.map((a) => ({ value: a.id, label: a.label }))
				]}
				bind:value={d.details.associatedWith}
			/>
		{/if}

		{#if hasDates}
			<fieldset>
				<legend>
					{kind === 'certification' ? 'Issue date' : kind === 'award' ? 'Date' : 'Start'}
				</legend>
				<div class="dates">
					{#if !yearOnly}<Select
							label="Start month"
							hideLabel
							options={MONTHS}
							bind:value={d.startMonth}
						/>{/if}
					<Select label="Start year" hideLabel options={YEARS} bind:value={d.startYear} />
				</div>
			</fieldset>
			{#if kind !== 'award'}
				{#if kind === 'certification'}
					<Checkbox bind:checked={d.details.noExpiry}>Doesn't expire</Checkbox>
				{:else}
					<Checkbox bind:checked={d.current}>{currentLabel}</Checkbox>
				{/if}
				{#if !d.current && !(kind === 'certification' && d.details.noExpiry)}
					<fieldset>
						<legend>{kind === 'certification' ? 'Expiry date' : 'End'}</legend>
						<div class="dates">
							{#if !yearOnly}<Select
									label="End month"
									hideLabel
									options={MONTHS}
									bind:value={d.endMonth}
								/>{/if}
							<Select label="End year" hideLabel options={YEARS} bind:value={d.endYear} />
						</div>
					</fieldset>
				{/if}
			{/if}
		{/if}

		{#if kind === 'education'}
			<TextField
				label="Grade (optional, e.g. CGPA 8.4)"
				bind:value={d.details.grade}
				maxlength={40}
			/>
			<TextField label="Activities and clubs" bind:value={d.details.activities} maxlength={500} />
		{/if}
		{#if kind === 'certification'}
			<TextField label="Credential ID" bind:value={d.details.credentialId} maxlength={80} />
			<TextField
				label="Credential URL"
				kind="url"
				placeholder="https://"
				bind:value={d.details.credentialUrl}
			/>
		{/if}

		{#if kind !== 'skill' && kind !== 'language' && kind !== 'certification'}
			<TextField
				label="Description"
				kind="multiline"
				rows={4}
				maxlength={2000}
				bind:value={d.description}
				hint="Up to 2,000 characters."
			/>
		{/if}

		{#if kind === 'experience'}
			<TagInput label="Skills used" bind:tags={d.details.skills} max={10} />
			<fieldset>
				<legend>Media links (up to 3)</legend>
				{#each [0, 1, 2] as i (i)}
					<TextField
						label="Media link {i + 1}"
						hideLabel
						kind="url"
						placeholder="https://"
						bind:value={d.details.mediaLinks[i]}
					/>
				{/each}
			</fieldset>
		{/if}
		{#if (kind === 'experience' || kind === 'education') && builds.length}
			<fieldset>
				<legend>Linked builds</legend>
				{#each builds as b (b.id)}
					<Toggle
						checked={d.builds.includes(b.id)}
						onchange={(on) =>
							(d.builds = on ? [...d.builds, b.id] : d.builds.filter((x) => x !== b.id))}
					>
						{b.name}
					</Toggle>
				{/each}
			</fieldset>
		{/if}

		<Select
			label="Who can see this"
			options={VISIBILITIES.map(([value, label]) => ({ value, label }))}
			bind:value={d.visibility}
		/>
	</div>
</Dialog>

{#snippet suggest()}
	{#if suggestions.length}
		<ul class="suggest" aria-label="Suggestions">
			{#each suggestions as s (s)}
				<li>
					<button type="button" onclick={() => ((d.organisation = s), (suggestions = []))}>
						{s}
					</button>
				</li>
			{/each}
		</ul>
	{/if}
{/snippet}

<style>
	.form {
		display: grid;
		gap: var(--space-3);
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

	.dates {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-2);
	}

	.suggest {
		list-style: none;
		margin: calc(-1 * var(--space-2)) 0 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.suggest button {
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-full);
		background: var(--raised);
		color: var(--paper);
		font: inherit;
		cursor: pointer;
	}

	.suggest button:hover {
		background: var(--hover);
	}

	.suggest button:active {
		background: var(--pressed);
	}
</style>
