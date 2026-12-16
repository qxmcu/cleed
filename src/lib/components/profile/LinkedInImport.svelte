<!--
  Optional LinkedIn import (build-spec › Career profile › Optional: import from LinkedIn).
  1. How to get the data download. 2. Drop the ZIP or the CSVs: read on this device only.
  3. Review grouped by section, every entry ticked, with a visibility picker; rows that can't be
  read say so. 4. Save selected. Re-imports show only new or changed entries.
-->
<script lang="ts">
	import Button from '../Button.svelte';
	import Checkbox from '../Checkbox.svelte';
	import Dialog from '../Dialog.svelte';
	import Select from '../Select.svelte';
	import TextField from '../TextField.svelte';
	import { api } from '#lib/client/api.ts';
	import { LINKEDIN_FILES, planImport, readZip, type ImportRow } from '#lib/shared/linkedin.ts';
	import {
		SECTION_LABELS,
		VISIBILITIES,
		type CareerKind,
		type Visibility
	} from '#lib/shared/career.ts';
	import type { CareerEntryView } from '#lib/server/content/career.ts';

	type Props = {
		open?: boolean;
		existing: CareerEntryView[];
		defaultVisibility: Visibility;
		onsaved: (saved: number) => void;
	};
	let { open = $bindable(false), existing, defaultVisibility, onsaved }: Props = $props();

	type Row = ImportRow & { changed?: boolean; pick?: boolean; visibility?: Visibility };
	let step = $state<'guide' | 'review'>('guide');
	let groups = $state<{ kind: CareerKind; rows: Row[] }[]>([]);
	let unchanged = $state(0);
	let reading = $state(false);
	let saving = $state(false);
	let error = $state<string | null>(null);

	async function pick(e: Event) {
		const files = [...((e.currentTarget as HTMLInputElement).files ?? [])];
		if (!files.length) return;
		reading = true;
		error = null;
		try {
			// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local, not reactive state
			const found = new Map<string, string>();
			for (const f of files) {
				if (/\.zip$/i.test(f.name)) {
					for (const [k, v] of await readZip(new Uint8Array(await f.arrayBuffer())))
						found.set(k, v);
				} else if (f.name.toLowerCase() in LINKEDIN_FILES)
					found.set(f.name.toLowerCase(), await f.text());
			}
			if (!found.size) {
				error =
					'None of the files we read were in this upload. Request the larger archive that includes Positions and Education.';
				return;
			}
			const plan = planImport(found, existing);
			unchanged = plan.unchanged;
			groups = [...plan.groups.entries()].map(([kind, rows]) => ({
				kind,
				rows: rows.map((r) => (r.ok ? { ...r, pick: true, visibility: defaultVisibility } : r))
			}));
			step = 'review';
		} catch {
			error =
				'That file couldn’t be read. Pick the ZIP LinkedIn emailed you, or the CSVs inside it.';
		} finally {
			reading = false;
		}
	}

	const chosen = $derived(groups.flatMap((g) => g.rows).filter((r) => r.ok && r.pick));

	async function save() {
		if (!chosen.length) return void (error = 'Pick at least one entry.');
		saving = true;
		error = null;
		const entries = chosen.map((r) => (r.ok ? { ...r.entry, visibility: r.visibility } : null));
		const res = await api<{ saved: number; skipped: number }>('/me/career/import', {
			body: { entries }
		});
		saving = false;
		if (!res.ok) return void (error = res.message);
		open = false;
		step = 'guide';
		groups = [];
		onsaved(res.data.saved);
	}
	const VIS = VISIBILITIES.map(([value, label]) => ({ value, label }));
</script>

<Dialog
	bind:open
	title="Import from LinkedIn"
	variant={step === 'review' ? 'confirm' : 'info'}
	confirmLabel={step === 'review' ? `Save ${chosen.length} selected` : 'Close'}
	submitting={saving}
	{error}
	size="lg"
	onconfirm={save}
>
	{#if step === 'guide'}
		<div class="guide">
			<p>
				LinkedIn's sign-in only shares your name, email and photo, so the import uses your own data
				download.
			</p>
			<ol>
				<li>On LinkedIn, open <strong>Me → Settings &amp; Privacy → Data privacy</strong>.</li>
				<li>Choose <strong>Download your data</strong>.</li>
				<li>
					Pick the archive that includes Positions and Education (request the larger archive if
					they're missing).
				</li>
				<li>Wait for LinkedIn's email, then download the ZIP.</li>
				<li>Choose the ZIP (or the CSVs from it) below.</li>
			</ol>
			<p class="consent">
				Cleed reads this file on your device and saves only the entries you choose.
			</p>
			<label class="drop">
				<input type="file" accept=".zip,.csv,application/zip,text/csv" multiple onchange={pick} />
				<span>{reading ? 'Reading…' : 'Choose the ZIP or CSV files'}</span>
			</label>
		</div>
	{:else}
		<div class="review">
			{#if unchanged}<p class="muted">
					{unchanged} entries are already on your profile and were left out.
				</p>{/if}
			{#if !groups.length}
				<p>Nothing new to import.</p>
			{/if}
			{#each groups as g (g.kind)}
				<section>
					<h3>{SECTION_LABELS[g.kind]}</h3>
					<ul>
						{#each g.rows as row, i (i)}
							<li>
								{#if row.ok}
									<Checkbox bind:checked={row.pick}>
										{row.entry.title || row.entry.organisation}
										{#if row.entry.organisation && row.entry.title}<span class="muted">
												· {row.entry.organisation}
											</span>{/if}
										{#if row.changed}<span class="muted">· Changed since last import</span>{/if}
									</Checkbox>
									{#if row.pick}
										<div class="edit">
											<TextField label="Title" bind:value={row.entry.title} maxlength={120} />
											<Select label="Who can see this" options={VIS} bind:value={row.visibility} />
										</div>
									{/if}
								{:else}
									<p class="bad">
										Couldn't read this row — add it by hand. <span class="muted">
											({row.file}, line {row.line})
										</span>
									</p>
								{/if}
							</li>
						{/each}
					</ul>
				</section>
			{/each}
			<Button size="sm" variant="ghost" onclick={() => ((step = 'guide'), (groups = []))}>
				Choose other files
			</Button>
		</div>
	{/if}
</Dialog>

<style>
	.guide,
	.review {
		display: grid;
		gap: var(--space-3);
	}

	p,
	ol,
	ul {
		margin: 0;
	}

	ol {
		padding-left: var(--space-5);
		display: grid;
		gap: var(--space-1);
	}

	ul {
		list-style: none;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	h3 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-body);
	}

	.consent,
	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.bad {
		color: var(--danger-text);
		font-size: var(--text-secondary);
	}

	.edit {
		display: grid;
		gap: var(--space-2);
		margin: var(--space-2) 0 0 var(--space-6);
	}

	.drop {
		display: grid;
		place-items: center;
		min-height: 120px;
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--raised);
		cursor: pointer;
		text-align: center;
	}

	.drop:hover {
		background: var(--hover);
	}

	.drop:has(input:focus-visible) {
		outline: 2px solid var(--text);
		outline-offset: 2px;
	}

	.drop input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
</style>
