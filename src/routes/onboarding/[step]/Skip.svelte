<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import { submitStep } from './steps.ts';
	let { step }: { step: number } = $props();
	let busy = $state(false);
</script>

<Button
	variant="ghost"
	full
	loading={busy}
	onclick={async () => {
		busy = true;
		await submitStep(step, { skip: true });
		busy = false;
	}}
>
	Skip for now
</Button>
