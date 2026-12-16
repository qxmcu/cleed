<!--
  A build's feedback form (build-spec › Feedback forms). States: open, closed, full, your own
  form, already answered, sent, and an error beside the question it is about.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import RadioGroup from '#lib/components/RadioGroup.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import RatingInput from '#lib/components/RatingInput.svelte';
	import HumanCheck from '#lib/components/HumanCheck.svelte';
	import { api } from '#lib/client/api.ts';
	import { FORM_LIMITS, parseAnswers, type Answer } from '#lib/shared/forms.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const form = $derived(data.form);

	// Every answer starts empty (bound fields can't start undefined). Each several-choices
	// question gets one flag per option, so each checkbox binds to its own flag.
	const qs = () => data.form.questions;
	const pick = <T,>(type: string[], make: (q: (typeof data.form.questions)[number]) => T) =>
		Object.fromEntries(
			qs()
				.filter((q) => type.includes(q.type))
				.map((q) => [q.id, make(q)])
		);
	let text = $state<Record<string, string>>(pick(['short', 'long'], () => ''));
	let single = $state<Record<string, string>>(pick(['single'], () => ''));
	let multi = $state<Record<string, boolean[]>>(
		pick(['multi'], (q) => (q.options ?? []).map(() => false))
	);
	let rating = $state<Record<string, number | null>>(pick(['rating'], () => null));
	let fieldError = $state<{ id: string; message: string } | null>(null);
	let formError = $state('');
	let sending = $state(false);
	let sent = $state(false);
	let human: HumanCheck | undefined = $state();

	function answers(): Record<string, Answer> {
		const out: Record<string, Answer> = {};
		for (const q of form.questions) {
			if (q.type === 'short' || q.type === 'long') {
				if (text[q.id]?.trim()) out[q.id] = text[q.id]!;
			} else if (q.type === 'single') {
				if (single[q.id] !== undefined && single[q.id] !== '') out[q.id] = Number(single[q.id]);
			} else if (q.type === 'multi') {
				const picked = (multi[q.id] ?? []).flatMap((on, i) => (on ? [i] : []));
				if (picked.length) out[q.id] = picked;
			} else if (rating[q.id]) out[q.id] = rating[q.id]!;
		}
		return out;
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		fieldError = null;
		formError = '';
		// Same checks as the server, run first so a human-check token isn't spent on a gap.
		const checked = parseAnswers(form.questions, answers());
		if (!checked.ok) {
			if (checked.question) {
				fieldError = { id: checked.question, message: checked.error };
				await tick();
				document.getElementById(`question-${checked.question}`)?.focus();
			} else formError = checked.error;
			return;
		}
		sending = true;
		const turnstileToken = human ? await human.token() : null;
		const res = await api(`/f/${form.slug}/responses`, {
			body: { answers: answers(), turnstileToken }
		});
		sending = false;
		if (res.ok) {
			sent = true;
			return;
		}
		human?.refresh();
		if (res.field) {
			fieldError = { id: res.field, message: res.message };
			await tick();
			document.getElementById(`question-${res.field}`)?.focus();
		} else formError = res.message;
	}

	const errorFor = (id: string) => (fieldError?.id === id ? fieldError.message : undefined);
</script>

<svelte:head>
	<title>{form.title} · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<article class="fill" aria-labelledby="form-title">
	<header>
		<p class="eyebrow">Feedback for <a href={form.build.url}>{form.build.name}</a></p>
		<h1 id="form-title">{form.title}</h1>
		{#if form.intro}<p class="intro">{form.intro}</p>{/if}
	</header>

	{#if sent}
		<section class="state" role="status">
			<h2>Thanks, your answers were sent.</h2>
			<p>The builder sees them without your name.</p>
			<Button href={form.build.url}>See {form.build.name}</Button>
		</section>
	{:else if form.own}
		<section class="state">
			<h2>This is your form</h2>
			<p>Share this page’s link. You can’t answer your own form.</p>
			<Button href="/forms">Your forms</Button>
		</section>
	{:else if form.answered}
		<section class="state">
			<h2>You’ve already answered this form</h2>
			<p>Thanks for helping {form.build.name}.</p>
		</section>
	{:else if form.status === 'closed'}
		<section class="state">
			<h2>This form is closed</h2>
			<p>It isn’t taking answers any more.</p>
		</section>
	{:else if form.full}
		<section class="state">
			<h2>This form is full</h2>
			<p>It has all the answers it can take.</p>
		</section>
	{:else}
		<form onsubmit={submit} novalidate>
			<ol class="questions">
				{#each form.questions as q, i (q.id)}
					<li id="question-{q.id}" tabindex="-1" class:invalid={fieldError?.id === q.id}>
						{#if q.type === 'short' || q.type === 'long'}
							<TextField
								label="{i + 1}. {q.label}{q.required ? ' (required)' : ''}"
								kind={q.type === 'long' ? 'multiline' : 'text'}
								maxlength={q.type === 'long' ? FORM_LIMITS.long : FORM_LIMITS.short}
								bind:value={text[q.id]}
								error={errorFor(q.id)}
							/>
						{:else if q.type === 'single'}
							<RadioGroup
								legend="{i + 1}. {q.label}{q.required ? ' (required)' : ''}"
								name={q.id}
								options={(q.options ?? []).map((o, n) => ({ value: String(n), label: o }))}
								bind:value={single[q.id]}
								error={errorFor(q.id)}
							/>
						{:else if q.type === 'multi'}
							<fieldset class="multi">
								<legend>{i + 1}. {q.label}{q.required ? ' (required)' : ''}</legend>
								<p class="hint">Pick any that apply.</p>
								{#each q.options ?? [] as option, n (option)}
									<Checkbox bind:checked={multi[q.id]![n]}>{option}</Checkbox>
								{/each}
								{#if errorFor(q.id)}<p class="error">{errorFor(q.id)}</p>{/if}
							</fieldset>
						{:else}
							<RatingInput
								legend="{i + 1}. {q.label}{q.required ? ' (required)' : ''}"
								name={q.id}
								bind:value={rating[q.id]}
							/>
							{#if errorFor(q.id)}<p class="error">{errorFor(q.id)}</p>{/if}
						{/if}
					</li>
				{/each}
			</ol>
			<p class="notice">
				Your answers go to the builder without your name. Don’t include personal details. See the
				<a href="/legal/privacy">Privacy Notice</a>.
			</p>
			{#if data.humanCheck}<HumanCheck bind:this={human} config={data.humanCheck} />{/if}
			{#if formError}<p class="error" role="alert">{formError}</p>{/if}
			<div class="actions">
				<Button type="submit" variant="primary" loading={sending}>Send answers</Button>
			</div>
		</form>
	{/if}
</article>

<style>
	.fill {
		display: grid;
		gap: var(--space-5);
		width: 100%;
		max-width: var(--max-form);
		margin-inline: auto;
		padding-block: var(--space-4) var(--space-7);
	}

	header {
		display: grid;
		gap: var(--space-2);
	}

	.eyebrow {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	.intro {
		margin: 0;
		white-space: pre-line;
	}

	form {
		display: grid;
		gap: var(--space-5);
	}

	.questions {
		display: grid;
		gap: 0;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.questions > li {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4) 0;
		border-bottom: 1px solid var(--rule);
	}

	.questions > li:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.multi {
		display: grid;
		gap: var(--space-1);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.multi legend {
		margin-bottom: var(--space-1);
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.hint,
	.notice {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-secondary);
	}

	.state {
		display: grid;
		justify-items: start;
		gap: var(--space-2);
		padding: var(--space-5);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	.state h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	.state p {
		margin: 0;
		color: var(--muted);
	}
</style>
