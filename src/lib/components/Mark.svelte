<!--
  Mark (letterpress stamp). Earned: one colour, slightly off-register. Locked: outline only,
  with how to earn it. Icons per spec: first boat, five boats, ten boats, star, quill,
  lantern, tree, seed. Placeholder line art until the final stamps are drawn.
-->
<script lang="ts">
	import { MARKS, type MarkId } from '#lib/shared/catalog.ts';

	type Props = { mark: MarkId; earned: boolean; earnedAt?: string };
	let { mark, earned, earnedAt }: Props = $props();
	const m = $derived(MARKS.find((x) => x.id === mark)!);
</script>

<figure class="mark" class:earned>
	<svg viewBox="0 0 64 64" aria-hidden="true">
		<circle class="ring" cx="32" cy="32" r="29" />
		<circle class="ring inner" cx="32" cy="32" r="24" />
		<g class="glyph">
			{#if m.icon === 'first-boat'}
				<path d="M18,38 L46,38 L41,45 L23,45 Z M32,18 L32,37 M32,20 L43,35 L32,35" />
			{:else if m.icon === 'five-boats'}
				<path d="M14,36 L28,36 L25,41 L17,41 Z M21,24 L21,35 M21,26 L27,34 L21,34" />
				<path d="M36,36 L50,36 L47,41 L39,41 Z M43,24 L43,35 M43,26 L49,34 L43,34" />
				<text x="32" y="52">5</text>
			{:else if m.icon === 'ten-boats'}
				<path d="M12,34 L24,34 L22,38 L14,38 Z M18,24 L18,33 M18,25 L23,32 L18,32" />
				<path d="M26,34 L38,34 L36,38 L28,38 Z M32,24 L32,33 M32,25 L37,32 L32,32" />
				<path d="M40,34 L52,34 L50,38 L42,38 Z M46,24 L46,33 M46,25 L51,32 L46,32" />
				<text x="32" y="52">10</text>
			{:else if m.icon === 'star'}
				<path d="M32,16 L36,27 L48,27 L38,34 L42,46 L32,39 L22,46 L26,34 L16,27 L28,27 Z" />
			{:else if m.icon === 'quill'}
				<path d="M44,16 C30,20 22,32 20,46 M44,16 C42,30 34,40 22,44 M20,46 L18,50" />
			{:else if m.icon === 'lantern'}
				<path
					d="M26,22 L38,22 L40,42 L24,42 Z M28,18 L36,18 M32,14 L32,18 M26,46 L38,46 M32,28 L32,36"
				/>
			{:else if m.icon === 'tree'}
				<path d="M32,14 L46,36 L18,36 Z M32,24 L42,42 L22,42 M32,42 L32,50" />
			{:else}
				<path d="M32,44 C22,40 22,26 32,18 C42,26 42,40 32,44 Z M32,44 L32,50 M32,22 L32,40" />
			{/if}
		</g>
	</svg>
	<figcaption>
		<span class="name">{m.label}</span>
		{#if earned}
			<span class="sub">{earnedAt ? `Earned ${earnedAt}` : 'Earned'}</span>
		{:else}
			<span class="sub">Locked · {m.how}</span>
		{/if}
	</figcaption>
</figure>

<style>
	.mark {
		display: grid;
		justify-items: center;
		gap: var(--space-2);
		width: 120px;
		margin: 0;
		text-align: center;
	}

	svg {
		width: 72px;
		height: 72px;
		color: var(--muted);
	}

	.earned svg {
		color: var(--tone-ochre);
		transform: rotate(-4deg);
	}

	.ring,
	.glyph {
		fill: none;
		stroke: currentcolor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.ring.inner {
		stroke-dasharray: 3 3;
	}

	.earned .ring:not(.inner) {
		stroke-width: 3;
	}

	/* off-register: the glyph sits a hair off the ring, like a letterpress print */
	.earned .glyph {
		stroke-width: 2.25;
		transform: translate(0.8px, -0.6px);
	}

	text {
		fill: currentcolor;
		stroke: none;
		font-family: var(--font-heading);
		font-size: 10px;
		font-weight: 600;
		text-anchor: middle;
	}

	.mark:not(.earned) svg {
		opacity: 0.7;
	}

	figcaption {
		display: grid;
		gap: 2px;
	}

	.name {
		font-size: var(--text-secondary);
		font-weight: 600;
	}

	.sub {
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
