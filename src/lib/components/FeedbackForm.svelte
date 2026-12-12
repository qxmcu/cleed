<!--
  Feedback form (spec: Feedback form). Quick: four 1–5 ratings + Would you use it?
  Full: the same plus "What works" and "What I'd change" (40+ characters each, live counter)
  and an optional screenshot (the uploader is passed in once /api/upload exists).
  States: empty, partially filled, too short, submitting, submitted, already reviewed (edit).
-->
<script lang="ts" module>
	export const MIN_TEXT = 40;
</script>

<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { CircleCheck } from '@lucide/svelte';
	import RatingInput from './RatingInput.svelte';
	import RadioGroup from './RadioGroup.svelte';
	import TextField from './TextField.svelte';
	import Tabs from './Tabs.svelte';
	import Button from './Button.svelte';

	export type FeedbackValue = {
		mode: 'quick' | 'full';
		idea: number | null;
		design: number | null;
		execution: number | null;
		usefulness: number | null;
		wouldUse: '' | 'yes' | 'maybe' | 'no';
		works: string;
		change: string;
	};

	type Props = {
		initial?: Partial<FeedbackValue>;
		existing?: boolean;
		screenshot?: Snippet;
		onsubmit: (v: FeedbackValue) => Promise<void>;
	};
	let { initial = {}, existing = false, screenshot, onsubmit }: Props = $props();

	let v = $state<FeedbackValue>({
		mode: 'quick',
		idea: null,
		design: null,
		execution: null,
		usefulness: null,
		wouldUse: '',
		works: '',
		change: '',
		...untrack(() => initial)
	});
	let submitting = $state(false);
	let submitted = $state(false);
	let error = $state<string | null>(null);
	let tried = $state(false);

	const ratingsDone = $derived(
		v.idea !== null &&
			v.design !== null &&
			v.execution !== null &&
			v.usefulness !== null &&
			v.wouldUse !== ''
	);
	const worksShort = $derived(v.mode === 'full' && v.works.trim().length < MIN_TEXT);
	const changeShort = $derived(v.mode === 'full' && v.change.trim().length < MIN_TEXT);
	const valid = $derived(ratingsDone && !worksShort && !changeShort);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		tried = true;
		if (!valid) return;
		submitting = true;
		error = null;
		try {
			await onsubmit($state.snapshot(v));
			submitted = true;
		} catch {
			error = 'Your feedback didn’t send. It’s still here; try again.';
		} finally {
			submitting = false;
		}
	}
</script>

{#if submitted}
	<div class="done" role="status">
		<CircleCheck size={20} strokeWidth={1.5} aria-hidden="true" />
		<p>Thanks! The builder will see it now.</p>
	</div>
{:else}
	<form class="feedback" onsubmit={submit} novalidate aria-busy={submitting || undefined}>
		{#if existing}<p class="note">
				You reviewed this build. You can edit your review for 7 days.
			</p>{/if}
		<Tabs
			label="Feedback type"
			variant="segmented"
			bind:active={v.mode}
			tabs={[
				{ id: 'quick', label: 'Quick' },
				{ id: 'full', label: 'Full review' }
			]}
		/>
		<p class="note">Only full reviews count toward Helpful karma and the feature queue.</p>

		<div class="ratings">
			<RatingInput legend="Idea" name="idea" bind:value={v.idea} disabled={submitting} />
			<RatingInput legend="Design" name="design" bind:value={v.design} disabled={submitting} />
			<RatingInput
				legend="Execution"
				name="execution"
				bind:value={v.execution}
				disabled={submitting}
			/>
			<RatingInput
				legend="Usefulness"
				name="usefulness"
				bind:value={v.usefulness}
				disabled={submitting}
			/>
		</div>
		<RadioGroup
			legend="Would you use it?"
			name="would-use"
			inline
			bind:value={v.wouldUse}
			disabled={submitting}
			options={[
				{ value: 'yes', label: 'Yes' },
				{ value: 'maybe', label: 'Maybe' },
				{ value: 'no', label: 'No' }
			]}
		/>
		{#if tried && !ratingsDone}<p class="err" role="alert">
				Rate all four and pick Yes, Maybe or No.
			</p>{/if}

		{#if v.mode === 'full'}
			<TextField
				label="What works"
				kind="multiline"
				bind:value={v.works}
				disabled={submitting}
				hint="At least {MIN_TEXT} characters."
				error={tried && worksShort
					? `Write at least ${MIN_TEXT} characters (${v.works.trim().length} so far).`
					: undefined}
			/>
			<TextField
				label="What I'd change"
				kind="multiline"
				bind:value={v.change}
				disabled={submitting}
				hint="At least {MIN_TEXT} characters."
				error={tried && changeShort
					? `Write at least ${MIN_TEXT} characters (${v.change.trim().length} so far).`
					: undefined}
			/>
			<p class="count" aria-live="polite">
				{v.works.trim().length} / {MIN_TEXT} · {v.change.trim().length} / {MIN_TEXT}
			</p>
			{#if screenshot}{@render screenshot()}{/if}
		{/if}

		{#if error}<p class="err" role="alert">{error}</p>{/if}
		<Button type="submit" variant="primary" loading={submitting} full>
			{existing ? 'Update feedback' : 'Give feedback'}
		</Button>
	</form>
{/if}

<style>
	.feedback {
		display: grid;
		gap: var(--space-4);
	}

	.ratings {
		display: grid;
		gap: var(--space-3);
	}

	.note,
	.count {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.err {
		margin: 0;
		color: var(--clay-text);
		font-size: var(--text-secondary);
	}

	.done {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		color: var(--olive-text);
	}

	.done p {
		margin: 0;
		color: var(--paper);
	}
</style>
