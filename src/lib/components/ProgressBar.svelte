<!-- Onboarding progress: "Step n of 5" with segment fills (no inline styles under the CSP). -->
<script lang="ts">
	let { step, total = 5 }: { step: number; total?: number } = $props();
</script>

<div class="progress">
	<p class="label" id="progress-label">Step {step} of {total}</p>
	<div
		class="track"
		role="progressbar"
		aria-labelledby="progress-label"
		aria-valuemin={1}
		aria-valuemax={total}
		aria-valuenow={step}
	>
		{#each { length: total } as _, i (i)}
			<span class="seg" class:done={i < step}></span>
		{/each}
	</div>
</div>

<style>
	.progress {
		display: grid;
		gap: var(--space-2);
	}

	.label {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.track {
		display: flex;
		gap: var(--space-1);
	}

	.seg {
		flex: 1;
		height: 4px;
		border-radius: var(--radius-full);
		background: var(--fill);
		transition: background-color var(--motion-fast) var(--ease);
	}

	.seg.done {
		background: var(--terracotta);
	}
</style>
