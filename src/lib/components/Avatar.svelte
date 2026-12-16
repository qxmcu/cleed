<!--
  Avatar: 24, 32, 48, 96 px squares. Image with a blurred loading state, fallback initials on a
  muted tone picked from the name, optional hairline frame for profile headers.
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
		border-radius: var(--radius);
		color: var(--text);
		font-weight: 600;
		line-height: 1;
		user-select: none;
	}

	.s24 {
		width: 24px;
		height: 24px;
		border-radius: var(--radius-sm);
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
		font-size: 34px;
		letter-spacing: var(--tracking-heading);
	}

	.tone-terracotta {
		background: var(--tone-terracotta);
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

	/* Profile headers: a hairline ring around the square. */
	.frame {
		outline: 1px solid var(--rule-strong);
		outline-offset: 3px;
	}

	@media (prefers-reduced-motion: reduce) {
		img {
			transition: none;
		}
	}
</style>
