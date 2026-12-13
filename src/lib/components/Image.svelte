<!--
  Image. Variants: inline, cover, gallery item. States: blur placeholder, loaded,
  failed (retry), lightbox open (when zoomable). Always sized (no layout shift), lazy, alt required.
  The placeholder is a tiny data: URL (ThumbHash rendered at upload time).
-->
<script lang="ts">
	import { ImageOff, RotateCw } from '@lucide/svelte';
	import Dialog from './Dialog.svelte';
	import { imgStatus } from './img-status.ts';

	type Props = {
		src: string;
		alt: string;
		width: number;
		height: number;
		placeholder?: string;
		variant?: 'inline' | 'cover' | 'gallery';
		zoomable?: boolean;
		aiGenerated?: boolean;
		eager?: boolean;
	};
	let {
		src,
		alt,
		width,
		height,
		placeholder,
		variant = 'inline',
		zoomable = true,
		aiGenerated = false,
		eager = false
	}: Props = $props();

	let status = $state<'loading' | 'loaded' | 'failed'>('loading');
	let attempt = $state(0);
	let lightbox = $state(false);
	const current = $derived(
		attempt ? `${src}${src.includes('?') ? '&' : '?'}retry=${attempt}` : src
	);

	function retry() {
		status = 'loading';
		attempt += 1;
	}
</script>

<figure class="image {variant}" class:failed={status === 'failed'}>
	<div class="frame" use:imgStatus={{ key: current, onchange: (s) => (status = s) }}>
		{#if placeholder && status === 'loading'}
			<img class="ph" src={placeholder} alt="" aria-hidden="true" {width} {height} />
		{/if}
		{#if status === 'failed'}
			<div class="fail" role="group" aria-label="Image failed to load">
				<ImageOff size={20} strokeWidth={1.5} aria-hidden="true" />
				<p>Image didn't load.</p>
				<button type="button" onclick={retry}>
					<RotateCw size={16} strokeWidth={1.5} /> Retry
				</button>
			</div>
		{:else}
			{#key current}
				<img
					class="main"
					class:shown={status === 'loaded'}
					src={current}
					{alt}
					{width}
					{height}
					loading={eager ? 'eager' : 'lazy'}
					decoding="async"
					data-track
				/>
			{/key}
			{#if zoomable && status === 'loaded'}
				<button
					type="button"
					class="zoom"
					aria-label="Open image: {alt}"
					onclick={() => (lightbox = true)}
				></button>
			{/if}
		{/if}
		{#if aiGenerated}<span class="ai">AI-generated</span>{/if}
	</div>
</figure>

{#if zoomable}
	<Dialog bind:open={lightbox} title={alt} size="lg" confirmLabel="Close">
		<img class="big" {src} {alt} {width} {height} />
	</Dialog>
{/if}

<style>
	.image {
		margin: 0;
	}

	.frame {
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-card);
		background: var(--fill);
	}

	img {
		display: block;
		width: 100%;
		height: auto;
	}

	.cover img,
	.gallery img {
		aspect-ratio: 16 / 9;
		object-fit: cover;
	}

	.gallery img {
		aspect-ratio: 1;
	}

	.cover .main {
		max-height: 360px;
	}

	.ph {
		position: absolute;
		inset: 0;
		height: 100%;
		object-fit: cover;
		filter: blur(16px);
		transform: scale(1.1);
	}

	.main {
		position: relative;
		opacity: 0;
		transition: opacity var(--motion-fast) var(--ease);
	}

	.main.shown {
		opacity: 1;
	}

	.zoom {
		position: absolute;
		inset: 0;
		border: 0;
		background: transparent;
		cursor: zoom-in;
	}

	.fail {
		display: grid;
		justify-items: center;
		gap: var(--space-2);
		padding: var(--space-6) var(--space-4);
		color: var(--muted);
		font-size: var(--text-secondary);
		aspect-ratio: 16 / 9;
		align-content: center;
	}

	.fail p {
		margin: 0;
	}

	.fail button {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		cursor: pointer;
	}

	.fail button:hover {
		background: var(--hover);
	}

	.fail button:active {
		background: var(--pressed);
	}

	.ai {
		position: absolute;
		bottom: var(--space-2);
		left: var(--space-2);
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-full);
		background: var(--scrim);
		color: var(--paper);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.big {
		max-height: 70dvh;
		object-fit: contain;
		border-radius: var(--radius-input);
	}
</style>
