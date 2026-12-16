<!--
  One feedback form, for its author: share it (link and README badge), read the answers and the
  counts, write and share the AI report (or save it as a PDF), edit or close the form.
-->
<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import CopyField from '#lib/components/forms/CopyField.svelte';
	import FormBuilder from '#lib/components/forms/FormBuilder.svelte';
	import Report from '#lib/components/forms/Report.svelte';
	import Tallies from '#lib/components/forms/Tallies.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { FORM_LIMITS, type Answer, type Question } from '#lib/shared/forms.ts';
	import { feedbackBadge } from '#lib/shared/badges.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const form = $derived(data.form);
	const origin = $derived(String(page.data.origin ?? page.url.origin));
	const link = $derived(`${origin}${form.url}`);
	const badge = $derived(feedbackBadge(origin, form.url, form.build.name));

	let open = $derived(data.form.status === 'open');
	let writing = $state(false);
	let editing = $state(false);
	let saving = $state(false);
	let editError = $state('');
	let confirmDelete = $state(false);

	async function setOpen(on: boolean) {
		const res = await api(`/forms/${form.id}`, {
			method: 'PATCH',
			body: { status: on ? 'open' : 'closed' }
		});
		if (!res.ok) {
			open = !on;
			return void toast('error', res.message);
		}
		toast('success', on ? 'The form is open' : 'The form is closed');
		await invalidateAll();
	}

	async function writeReport() {
		writing = true;
		const res = await api(`/forms/${form.id}/report`, { method: 'POST' });
		writing = false;
		if (!res.ok) return void toast('error', res.message);
		await invalidateAll();
	}

	async function share(on: boolean) {
		const res = await api(`/forms/${form.id}/report/share`, {
			method: 'PUT',
			body: { shared: on }
		});
		if (!res.ok) return void toast('error', res.message);
		await invalidateAll();
	}

	async function save(v: { title: string; intro: string; questions: Omit<Question, 'id'>[] }) {
		saving = true;
		const locked = form.responseCount > 0;
		const res = await api(`/forms/${form.id}`, {
			method: 'PATCH',
			body: locked ? { title: v.title, intro: v.intro } : v
		});
		saving = false;
		if (!res.ok) return void (editError = res.message);
		editing = false;
		toast('success', 'Form saved');
		await invalidateAll();
	}

	async function removeAnswer(id: string) {
		const res = await api(`/forms/${form.id}/responses/${id}`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		toast('success', 'Answer removed');
		await invalidateAll();
	}

	async function remove() {
		const res = await api(`/forms/${form.id}`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		await goto('/forms');
	}

	function show(q: Question, a: Answer | undefined) {
		if (a === undefined) return '—';
		if (q.type === 'single' && typeof a === 'number') return q.options?.[a] ?? '—';
		if (q.type === 'multi' && Array.isArray(a)) return a.map((i) => q.options?.[i]).join(', ');
		if (q.type === 'rating') return `${a} of 5`;
		return String(a);
	}

	const canReport = $derived(
		form.responseCount >= FORM_LIMITS.reportMin &&
			(!data.report || data.report.responseCount !== form.responseCount)
	);
</script>

<svelte:head><title>{form.title} · Feedback forms · cleed.</title></svelte:head>

<section class="manage" aria-labelledby="form-title">
	<div class="no-print">
		<p class="back"><a href="/forms">Feedback forms</a></p>
		<h1 id="form-title">{form.title}</h1>
		<p class="meta">
			For <a href={form.build.url}>{form.build.name}</a> · {form.responseCount}
			{form.responseCount === 1 ? 'answer' : 'answers'} · made <RelativeTime at={form.createdAt} />
		</p>
	</div>

	<section class="block no-print" aria-labelledby="share-title">
		<h2 id="share-title">Share</h2>
		<CopyField label="Form link" value={link} />
		<Toggle bind:checked={open} onchange={setOpen}>Taking answers</Toggle>
		<div class="badge">
			<p class="sub">README badge</p>
			<img src={badge.image} alt={badge.alt} width={badge.width} height={badge.height} />
			<CopyField label="Markdown" value={badge.markdown} multiline />
			<CopyField label="HTML" value={badge.html} multiline />
		</div>
	</section>

	<section class="block" aria-labelledby="report-title">
		<div class="row no-print">
			<h2 id="report-title">Report</h2>
			<div class="actions">
				{#if data.report}
					<Button size="sm" onclick={() => window.print()}>Save as PDF</Button>
				{/if}
				<Button
					size="sm"
					variant={data.report ? 'secondary' : 'primary'}
					loading={writing}
					disabled={!canReport}
					onclick={writeReport}
				>
					{data.report ? 'Update report' : 'Write report'}
				</Button>
			</div>
		</div>
		{#if data.report}
			<div class="print-head">
				<h1>{form.title}</h1>
				<p class="meta">Feedback report for {form.build.name} · cleed.</p>
			</div>
			<Report {...data.report} screenCounts={false} />
			<div class="sharebox no-print">
				<Toggle checked={!!data.report.shareUrl} onchange={share}>
					Share a view-only link to this report
				</Toggle>
				{#if data.report.shareUrl}
					<CopyField label="Report link" value="{origin}{data.report.shareUrl}" />
					<p class="sub">
						Anyone with the link sees the summary and counts, never the answers themselves. Turning
						it off ends the link.
					</p>
				{/if}
			</div>
		{:else if form.responseCount < FORM_LIMITS.reportMin}
			<p class="sub">
				A report needs at least {FORM_LIMITS.reportMin} answers. The AI sorts them into a summary, what
				people liked, problems, fixes and next steps.
			</p>
		{:else}
			<p class="sub">
				Write a report to sort the answers into a summary, likes, problems, fixes and next steps.
			</p>
		{/if}
	</section>

	<section class="block no-print" aria-labelledby="answers-title">
		<h2 id="answers-title">Answers</h2>
		{#if !form.responseCount}
			<EmptyState title="No answers yet" text="Share the link to start collecting feedback." />
		{:else}
			{#if data.tallies}<Tallies tallies={data.tallies} total={form.responseCount} />{/if}
			<ol class="responses">
				{#each data.responses as r (r.id)}
					<li>
						<div class="rhead">
							<span class="sub">Answered <RelativeTime at={r.createdAt} /></span>
							<Button size="sm" variant="ghost" onclick={() => removeAnswer(r.id)}>Remove</Button>
						</div>
						<dl>
							{#each form.questions as q (q.id)}
								<dt>{q.label}</dt>
								<dd>{show(q, r.answers[q.id])}</dd>
							{/each}
						</dl>
					</li>
				{/each}
			</ol>
			{#if data.next}<Button href="?after={data.next}">Older answers</Button>{/if}
		{/if}
	</section>

	<section class="block no-print" aria-labelledby="settings-title">
		<h2 id="settings-title">Edit</h2>
		{#if editing}
			{#if form.responseCount > 0}
				<p class="sub">
					Questions are locked now that people have answered. You can still change the title and
					introduction.
				</p>
			{/if}
			<FormBuilder
				title={form.title}
				intro={form.intro}
				questions={form.questions}
				editing
				submitLabel="Save"
				busy={saving}
				serverError={editError}
				onsubmit={save}
			/>
		{:else}
			<div class="actions">
				<Button onclick={() => (editing = true)}>Edit form</Button>
				<Button variant="danger" onclick={() => (confirmDelete = true)}>Delete form</Button>
			</div>
		{/if}
	</section>
</section>

<Dialog
	bind:open={confirmDelete}
	title="Delete this form?"
	variant="danger"
	confirmLabel="Delete form"
	onconfirm={remove}
>
	<p>Its answers and report go too. This can’t be undone.</p>
</Dialog>

<style>
	.manage {
		display: grid;
		gap: var(--space-6);
		width: 100%;
	}

	.back,
	.meta,
	.sub {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	h1 {
		margin: var(--space-1) 0;
		font-size: var(--text-page-title);
	}

	h2 {
		margin: 0;
		font-size: var(--text-section);
	}

	.block {
		display: grid;
		gap: var(--space-4);
		padding-top: var(--space-5);
		border-top: 1px solid var(--rule);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.badge,
	.sharebox {
		display: grid;
		gap: var(--space-3);
	}

	.badge img {
		display: block;
		max-width: 100%;
		height: auto;
	}

	.responses {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.responses > li {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	.rhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	dl {
		display: grid;
		grid-template-columns: minmax(0, 14rem) minmax(0, 1fr);
		gap: var(--space-1) var(--space-4);
		margin: 0;
		font-size: var(--text-secondary);
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
		white-space: pre-line;
	}

	@media (width < 600px) {
		dl {
			grid-template-columns: minmax(0, 1fr);
		}

		dd {
			margin-bottom: var(--space-2);
		}
	}

	.print-head {
		display: none;
	}

	@media print {
		.no-print {
			display: none;
		}

		.print-head {
			display: block;
		}

		.block {
			border: 0;
		}
	}
</style>
