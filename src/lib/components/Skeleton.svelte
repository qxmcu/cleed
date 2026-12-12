<!-- Skeleton: card, list row, profile header. Shimmer is off under reduced motion. -->
<script lang="ts">
	let {
		variant = 'card',
		label = 'Loading'
	}: { variant?: 'card' | 'row' | 'profile'; label?: string } = $props();
</script>

<div class="sk {variant}" role="status" aria-label={label} aria-busy="true">
	{#if variant === 'card'}
		<div class="line head"><span class="circle"></span><span class="bar w30"></span></div>
		<span class="bar w70 tall"></span>
		<span class="bar w90"></span>
		<span class="bar w60"></span>
		<span class="block"></span>
	{:else if variant === 'row'}
		<span class="circle"></span>
		<div class="stack"><span class="bar w60"></span><span class="bar w30"></span></div>
	{:else}
		<span class="circle big"></span>
		<div class="stack">
			<span class="bar w40 tall"></span><span class="bar w30"></span><span class="bar w70"></span>
		</div>
	{/if}
</div>

<style>
	.sk {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.row,
	.profile {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.profile {
		gap: var(--space-5);
		padding: var(--space-5);
	}

	.line {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}

	.stack {
		display: grid;
		flex: 1;
		gap: var(--space-2);
	}

	.bar,
	.circle,
	.block {
		display: block;
		background: var(--fill);
		animation: pulse 1.4s ease-in-out infinite;
	}

	.bar {
		height: 12px;
		border-radius: var(--radius-input);
	}

	.bar.tall {
		height: 20px;
	}

	.circle {
		flex: none;
		width: 32px;
		height: 32px;
		border-radius: var(--radius-full);
	}

	.circle.big {
		width: 96px;
		height: 96px;
	}

	.block {
		height: 160px;
		border-radius: var(--radius-card);
	}

	.w30 {
		width: 30%;
	}

	.w40 {
		width: 40%;
	}

	.w60 {
		width: 60%;
	}

	.w70 {
		width: 70%;
	}

	.w90 {
		width: 90%;
	}

	@keyframes pulse {
		50% {
			opacity: 0.5;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bar,
		.circle,
		.block {
			animation: none;
		}
	}

	:global([data-reduce-motion='true']) .bar,
	:global([data-reduce-motion='true']) .circle,
	:global([data-reduce-motion='true']) .block {
		animation: none;
	}
</style>
