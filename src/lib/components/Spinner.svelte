<script lang="ts">
	let { label = 'Loading' }: { label?: string } = $props();
</script>

<svg class="spinner" viewBox="0 0 24 24" width="16" height="16" role="img" aria-label={label}>
	<circle cx="12" cy="12" r="9" fill="none" stroke-width="2" />
</svg>

<style>
	.spinner {
		flex: none;
		animation: spin 0.8s linear infinite;
	}

	circle {
		stroke: currentcolor;
		stroke-dasharray: 40 60;
		stroke-linecap: round;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
</style>
