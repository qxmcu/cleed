<!--
  Give feedback / edit your feedback (build-spec › Feedback form): a dialog that becomes a bottom
  sheet on phones (Dialog handles both). Wraps FeedbackForm and sends to the feedback API.
-->
<script lang="ts">
	import Dialog from '../Dialog.svelte';
	import FeedbackForm, { type FeedbackValue } from '../FeedbackForm.svelte';
	import { api } from '#lib/client/api.ts';
	import type { FeedbackItem } from '#lib/server/content/feedback.ts';

	type Props = {
		open?: boolean;
		buildId: string;
		buildName: string;
		existing?: FeedbackItem | null;
		onsaved: () => void;
	};
	let { open = $bindable(false), buildId, buildName, existing = null, onsaved }: Props = $props();

	const initial = $derived<Partial<FeedbackValue>>(
		existing
			? {
					mode: existing.isFull ? 'full' : 'quick',
					...existing.ratings,
					wouldUse: existing.wouldUse,
					works: existing.works ?? '',
					change: existing.change ?? ''
				}
			: {}
	);

	async function send(v: FeedbackValue) {
		const body = {
			idea: v.idea,
			design: v.design,
			execution: v.execution,
			usefulness: v.usefulness,
			wouldUse: v.wouldUse,
			...(v.mode === 'full' ? { works: v.works, change: v.change } : {})
		};
		const res = existing
			? await api(`/feedback/${existing.id}`, { method: 'PATCH', body })
			: await api(`/builds/${buildId}/feedback`, { body });
		if (!res.ok) throw new Error(res.message);
		onsaved();
	}
</script>

<Dialog bind:open title={existing ? 'Edit your feedback' : `Feedback on ${buildName}`} variant="form" size="lg">
	{#key existing?.id ?? 'new'}
		<FeedbackForm {initial} existing={!!existing} onsubmit={send} />
	{/key}
</Dialog>
