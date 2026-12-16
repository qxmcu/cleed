<!--
  Feedback form builder: title, introduction, then up to 15 questions of five types, each with
  its own options (choice questions) and a Required switch. Starts from a template. The server
  repeats every check (src/lib/shared/forms.ts).
-->
<script lang="ts">
	import { ArrowDown, ArrowUp, Plus, Trash2 } from '@lucide/svelte';
	import Button from '../Button.svelte';
	import TextField from '../TextField.svelte';
	import Select from '../Select.svelte';
	import Toggle from '../Toggle.svelte';
	import {
		FORM_LIMITS,
		FORM_TEMPLATES,
		QUESTION_TYPE_LABELS,
		QUESTION_TYPES,
		parseFormMeta,
		parseQuestions,
		type Question,
		type QuestionType
	} from '#lib/shared/forms.ts';

	type Draft = {
		key: number;
		type: QuestionType;
		label: string;
		required: boolean;
		options: string[];
	};
	type Props = {
		title?: string;
		intro?: string;
		questions?: Omit<Question, 'id'>[];
		/** Hide the template picker (editing an existing form). */
		editing?: boolean;
		submitLabel: string;
		busy?: boolean;
		serverError?: string;
		onsubmit: (value: { title: string; intro: string; questions: Omit<Question, 'id'>[] }) => void;
	};
	let {
		title = '',
		intro = '',
		questions = FORM_TEMPLATES[0]!.questions,
		editing = false,
		submitLabel,
		busy = false,
		serverError = '',
		onsubmit
	}: Props = $props();

	let seq = 0;
	const toDraft = (q: Omit<Question, 'id'>): Draft => ({
		key: ++seq,
		type: q.type,
		label: q.label,
		required: q.required,
		options: q.options ? [...q.options] : ['', '']
	});

	// The props only seed the editor; edits stay local until submit.
	const seed = () => ({ title, intro, questions });
	const initial = seed();
	let formTitle = $state(initial.title);
	let formIntro = $state(initial.intro);
	let drafts = $state<Draft[]>(initial.questions.map(toDraft));
	let template = $state(FORM_TEMPLATES[0]!.id);
	let error = $state('');

	const typeOptions = QUESTION_TYPES.map((t) => ({ value: t, label: QUESTION_TYPE_LABELS[t] }));
	const hasOptions = (t: QuestionType) => t === 'single' || t === 'multi';

	function useTemplate() {
		const t = FORM_TEMPLATES.find((x) => x.id === template);
		if (t) drafts = t.questions.map(toDraft);
	}

	function add() {
		if (drafts.length >= FORM_LIMITS.questions) return;
		drafts.push({ key: ++seq, type: 'long', label: '', required: false, options: ['', ''] });
	}

	function move(i: number, by: -1 | 1) {
		const j = i + by;
		if (j < 0 || j >= drafts.length) return;
		[drafts[i], drafts[j]] = [drafts[j]!, drafts[i]!];
	}

	function value() {
		return {
			title: formTitle,
			intro: formIntro,
			questions: drafts.map((d) => ({
				type: d.type,
				label: d.label,
				required: d.required,
				...(hasOptions(d.type) ? { options: d.options } : {})
			}))
		};
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		const v = value();
		const meta = parseFormMeta(v);
		if (!meta.ok) return void (error = meta.error);
		const qs = parseQuestions(v.questions);
		if (!qs.ok) return void (error = qs.error);
		error = '';
		onsubmit(v);
	}
</script>

<form class="builder" onsubmit={submit} novalidate>
	<TextField label="Title" bind:value={formTitle} maxlength={FORM_LIMITS.title} required />
	<TextField
		label="Introduction (optional)"
		kind="multiline"
		rows={3}
		bind:value={formIntro}
		maxlength={FORM_LIMITS.intro}
		hint="Say what you’d like feedback on."
	/>

	{#if !editing}
		<div class="template">
			<Select
				label="Start from"
				options={FORM_TEMPLATES.map((t) => ({ value: t.id, label: t.name }))}
				bind:value={template}
			/>
			<Button size="sm" onclick={useTemplate}>Use template</Button>
		</div>
	{/if}

	<ol class="questions" aria-label="Questions">
		{#each drafts as d, i (d.key)}
			<li>
				<div class="qhead">
					<span class="num">Question {i + 1}</span>
					<div class="tools">
						<button
							type="button"
							class="icon"
							aria-label="Move question {i + 1} up"
							disabled={i === 0}
							onclick={() => move(i, -1)}
						>
							<ArrowUp size={16} strokeWidth={1.5} />
						</button>
						<button
							type="button"
							class="icon"
							aria-label="Move question {i + 1} down"
							disabled={i === drafts.length - 1}
							onclick={() => move(i, 1)}
						>
							<ArrowDown size={16} strokeWidth={1.5} />
						</button>
						<button
							type="button"
							class="icon"
							aria-label="Remove question {i + 1}"
							disabled={drafts.length === 1}
							onclick={() => drafts.splice(i, 1)}
						>
							<Trash2 size={16} strokeWidth={1.5} />
						</button>
					</div>
				</div>
				<TextField
					label="Question {i + 1} text"
					bind:value={d.label}
					maxlength={FORM_LIMITS.label}
				/>
				<div class="row">
					<Select label="Question {i + 1} type" options={typeOptions} bind:value={d.type} />
					<Toggle bind:checked={d.required}>Required</Toggle>
				</div>
				{#if hasOptions(d.type)}
					<fieldset class="options">
						<legend>Options ({FORM_LIMITS.optionsMin} to {FORM_LIMITS.optionsMax})</legend>
						{#each d.options as _, n (n)}
							<div class="option">
								<TextField
									label="Question {i + 1} option {n + 1}"
									hideLabel
									placeholder="Option {n + 1}"
									bind:value={d.options[n]}
									maxlength={FORM_LIMITS.option}
								/>
								<button
									type="button"
									class="icon"
									aria-label="Remove option {n + 1} from question {i + 1}"
									disabled={d.options.length <= FORM_LIMITS.optionsMin}
									onclick={() => d.options.splice(n, 1)}
								>
									<Trash2 size={16} strokeWidth={1.5} />
								</button>
							</div>
						{/each}
						{#if d.options.length < FORM_LIMITS.optionsMax}
							<Button size="sm" variant="ghost" onclick={() => d.options.push('')}>
								{#snippet icon()}<Plus size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
								Add option
							</Button>
						{/if}
					</fieldset>
				{/if}
			</li>
		{/each}
	</ol>
	{#if drafts.length < FORM_LIMITS.questions}
		<div>
			<Button onclick={add}>
				{#snippet icon()}<Plus size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
				Add a question
			</Button>
		</div>
	{/if}

	{#if error || serverError}<p class="error" role="alert">{error || serverError}</p>{/if}
	<div class="actions">
		<Button type="submit" variant="primary" loading={busy}>{submitLabel}</Button>
	</div>
</form>

<style>
	.builder {
		display: grid;
		gap: var(--space-4);
	}

	.template,
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--space-3);
	}

	.row {
		align-items: center;
		justify-content: space-between;
	}

	.questions {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.questions > li {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}

	.qhead {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.num {
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.tools {
		display: flex;
		gap: var(--space-1);
	}

	.icon {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.icon:hover:not(:disabled) {
		background: var(--hover);
		color: var(--text);
	}

	.icon:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.icon:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.options {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: var(--space-2);
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.option {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: start;
		gap: var(--space-2);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-secondary);
	}
</style>
