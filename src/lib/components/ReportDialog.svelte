<!--
  Report dialog for a post, comment, user or community: pick reason → optional note → sent.
  The reason list is passed in (the spec doesn't fix it yet; see docs/progress.md).
-->
<script lang="ts">
	import { CircleCheck } from '@lucide/svelte';
	import Dialog from './Dialog.svelte';
	import RadioGroup from './RadioGroup.svelte';
	import TextField from './TextField.svelte';
	import Button from './Button.svelte';

	export type ReportTarget =
		'post' | 'comment' | 'user' | 'community' | 'feedback' | 'career' | 'message' | 'conversation';
	type Props = {
		open?: boolean;
		target: ReportTarget;
		reasons: { value: string; label: string }[];
		onsubmit: (r: { reason: string; note: string }) => Promise<void>;
	};
	let { open = $bindable(false), target, reasons, onsubmit }: Props = $props();

	let step = $state<'reason' | 'note' | 'sent'>('reason');
	let reason = $state('');
	let note = $state('');
	let submitting = $state(false);
	let error = $state<string | null>(null);
	let reasonError = $state<string | undefined>();

	const TITLES: Record<ReportTarget, string> = {
		post: 'Report post',
		comment: 'Report comment',
		user: 'Report member',
		community: 'Report community',
		feedback: 'Report feedback',
		career: 'Report career entry',
		message: 'Report message',
		conversation: 'Report conversation'
	};

	async function send() {
		submitting = true;
		error = null;
		try {
			await onsubmit({ reason, note });
			step = 'sent';
		} catch {
			error = 'Your report didn’t send. Check your connection and try again.';
		} finally {
			submitting = false;
		}
	}
	function reset() {
		step = 'reason';
		reason = '';
		note = '';
		error = null;
		reasonError = undefined;
	}
</script>

<Dialog bind:open title={TITLES[target]} variant="form" {submitting} {error} onclose={reset}>
	{#if step === 'reason'}
		<RadioGroup
			legend="What's wrong?"
			name="report-reason"
			options={reasons}
			bind:value={reason}
			error={reasonError}
		/>
		<div class="row">
			<Button
				variant="primary"
				onclick={() => {
					if (!reason) {
						reasonError = 'Pick a reason first.';
						return;
					}
					reasonError = undefined;
					step = 'note';
				}}
			>
				Next
			</Button>
		</div>
	{:else if step === 'note'}
		<TextField
			label="Anything a moderator should know? (optional)"
			kind="multiline"
			maxlength={500}
			bind:value={note}
		/>
		<div class="row">
			<Button variant="ghost" onclick={() => (step = 'reason')} disabled={submitting}>Back</Button>
			<Button variant="primary" loading={submitting} onclick={send}>Send report</Button>
		</div>
	{:else}
		<div class="sent" role="status">
			<CircleCheck size={20} strokeWidth={1.5} aria-hidden="true" />
			<p>Thanks. A human will look at it. You'll get a notification when it's handled.</p>
		</div>
		<div class="row">
			<Button
				onclick={() => {
					open = false;
					reset();
				}}
			>
				Close
			</Button>
		</div>
	{/if}
</Dialog>

<style>
	.row {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}

	.sent {
		display: flex;
		gap: var(--space-3);
		color: var(--olive-text);
	}

	.sent p {
		margin: 0;
		color: var(--paper);
	}
</style>
