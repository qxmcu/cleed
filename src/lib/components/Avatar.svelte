<!--
  Avatar: 24, 32, 48, 96 px. Image with a blurred loading state, fallback initials on a
  palette colour picked from the name, optional paper-cut frame for profile headers.
-->
<script lang="ts">
	import { imgStatus } from './img-status.ts';
	type Props = {
		name: string;
		src?: string | null;
		size?: 24 | 32 | 48 | 96;
		frame?: boolean;
		decorative?: boolean;
	};
	let { name, src = null, size = 32, frame = false, decorative = false }: Props = $props();

	const TONES = ['terracotta', 'ochre', 'olive', 'dusty-blue', 'clay'] as const;
	const tone = $derived.by(() => {
		let h = 0;
		for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
		return TONES[h % TONES.length];
	});
	const initials = $derived(
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((w) => Array.from(w)[0] ?? '')
			.join('')
			.toUpperCase() || '?'
	);
	let loaded = $state(false);
	let failed = $state(false);
</script>

<span
	class="avatar s{size} tone-{tone}"
	class:frame
	role={decorative ? undefined : 'img'}
	aria-label={decorative ? undefined : name}
	aria-hidden={decorative || undefined}
	use:imgStatus={{
		key: src,
		onchange: (s) => (s === 'loaded' ? (loaded = true) : (failed = true))
	}}
>
	{#if src && !failed}
		<img
			{src}
			alt=""
			width={size}
			height={size}
			loading="lazy"
			decoding="async"
			class:loaded
			data-track
		/>
	{:else}
		<span class="initials">{initials}</span>
	{/if}
</span>

<style>
	.avatar {
		position: relative;
		display: inline-grid;
		flex: none;
		place-items: center;
		overflow: hidden;
		border-radius: var(--radius-full);
		color: var(--on-accent);
		font-weight: 600;
		line-height: 1;
		user-select: none;
	}

	.s24 {
		width: 24px;
		height: 24px;
		font-size: 10px;
	}

	.s32 {
		width: 32px;
		height: 32px;
		font-size: 12px;
	}

	.s48 {
		width: 48px;
		height: 48px;
		font-size: 16px;
	}

	.s96 {
		width: 96px;
		height: 96px;
		font-family: var(--font-heading);
		font-size: 36px;
	}

	.tone-terracotta {
		background: var(--accent);
		color: var(--on-accent);
	}

	.tone-ochre {
		background: var(--tone-ochre);
	}

	.tone-olive {
		background: var(--tone-olive);
	}

	.tone-dusty-blue {
		background: var(--tone-blue);
	}

	.tone-clay {
		background: var(--tone-clay);
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		filter: blur(8px);
		transform: scale(1.1);
		transition:
			filter var(--motion-fast) var(--ease),
			transform var(--motion-fast) var(--ease);
	}

	img.loaded {
		filter: none;
		transform: none;
	}

	/* Paper-cut frame: an uneven cut ring in surface tone, made with a clip-path, no shadow. */
	.frame {
		overflow: visible;
		background: transparent;
	}

	.frame::before {
		content: '';
		position: absolute;
		inset: -6px;
		z-index: -1;
		background: var(--raised);
		clip-path: polygon(
			50% 0%,
			63% 2%,
			76% 6%,
			88% 15%,
			96% 27%,
			100% 41%,
			99% 56%,
			96% 70%,
			88% 83%,
			77% 93%,
			63% 99%,
			49% 100%,
			35% 98%,
			22% 93%,
			11% 84%,
			4% 71%,
			0% 56%,
			1% 41%,
			5% 27%,
			13% 15%,
			24% 6%,
			37% 1%
		);
	}

	.frame img,
	.frame .initials {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		border-radius: var(--radius-full);
	}

	.frame.tone-terracotta .initials {
		background: var(--accent);
	}

	.frame.tone-ochre .initials {
		background: var(--tone-ochre);
	}

	.frame.tone-olive .initials {
		background: var(--tone-olive);
	}

	.frame.tone-dusty-blue .initials {
		background: var(--tone-blue);
	}

	.frame.tone-clay .initials {
		background: var(--tone-clay);
	}

	.frame.tone-terracotta,
	.frame.tone-ochre,
	.frame.tone-olive,
	.frame.tone-dusty-blue,
	.frame.tone-clay {
		background: transparent;
	}
</style>
