<!-- Profile cover pattern: the member's cut-out motif repeated in their accent colour. -->
<script lang="ts">
	type Props = { accent: string; motif: string };
	let { accent, motif }: Props = $props();
	const SPOTS = [
		[30, 40, 0.9, -12],
		[120, 90, 0.6, 18],
		[210, 30, 0.75, 40],
		[300, 100, 1, -25],
		[390, 45, 0.55, 8],
		[480, 95, 0.85, 60],
		[570, 35, 0.65, -40],
		[660, 85, 0.9, 15]
	] as const;
</script>

<svg
	class="cover {accent}"
	viewBox="0 0 720 140"
	preserveAspectRatio="xMidYMid slice"
	aria-hidden="true"
>
	<rect class="ground" width="720" height="140" />
	{#each SPOTS as [x, y, s, r], i (i)}
		<g transform="translate({x} {y}) rotate({r}) scale({s})" class:alt={i % 3 === 1}>
			{#if motif === 'spiral'}
				<path d="M0,0 m-4,0 a4,4 0 1,1 8,0 a8,8 0 1,1 -16,0 a12,12 0 1,1 24,0 a16,16 0 1,1 -32,0" />
			{:else if motif === 'sun'}
				<circle r="12" />
				<path
					d="M0,-26 L4,-16 L-4,-16 Z M0,26 L4,16 L-4,16 Z M-26,0 L-16,4 L-16,-4 Z M26,0 L16,4 L16,-4 Z"
				/>
			{:else if motif === 'wave'}
				<path
					d="M-30,0 C-20,-14 -10,-14 0,0 C10,14 20,14 30,0 L30,8 C20,22 10,22 0,8 C-10,-6 -20,-6 -30,8 Z"
				/>
			{:else if motif === 'comb'}
				<path
					d="M-24,-8 L24,-8 L24,0 L-24,0 Z M-22,0 L-18,0 L-18,16 L-22,16 Z M-10,0 L-6,0 L-6,16 L-10,16 Z M2,0 L6,0 L6,16 L2,16 Z M14,0 L18,0 L18,16 L14,16 Z"
				/>
			{:else if motif === 'seed-pod'}
				<path d="M0,-26 C16,-12 16,12 0,26 C-16,12 -16,-12 0,-26 Z" />
				<circle class="hole" cy="-8" r="3" /><circle class="hole" r="3" /><circle
					class="hole"
					cy="8"
					r="3"
				/>
			{:else}
				<path d="M0,-28 C18,-14 18,10 0,28 C-18,10 -18,-14 0,-28 Z M0,-24 L0,26" />
			{/if}
		</g>
	{/each}
</svg>

<style>
	.cover {
		display: block;
		width: 100%;
		height: 112px;
		border-radius: var(--radius-card);
	}

	.ground {
		fill: var(--surface);
	}

	/* The member's motif, kept quiet so the cover reads as texture, not decoration. */
	g {
		fill: var(--accent);
		opacity: 0.4;
	}

	g.alt {
		opacity: 0.22;
	}

	.hole {
		fill: var(--surface);
	}

	.ochre g {
		fill: var(--tone-ochre);
	}

	.olive g {
		fill: var(--tone-olive);
	}

	.dusty-blue g {
		fill: var(--tone-blue);
	}

	.clay g {
		fill: var(--tone-clay);
	}

	@media (width >= 768px) {
		.cover {
			height: 140px;
		}
	}
</style>
