<!--
  Image upload for the editor (build-spec › Editor; Legal checkpoint 8). Rendered only while
  UPLOADS_ENABLED is on. Pick, drop or paste up to 4 images; each is compressed in the browser
  to WebP (JPEG where WebP encoding is missing) at 200 KB or less, then sent to /api/upload,
  which checks it again. Alt text is required; "AI-generated or AI-edited" is asked per image.
-->
<script lang="ts">
	import { ImagePlus, X } from '@lucide/svelte';
	import TextField from '../TextField.svelte';
	import Toggle from '../Toggle.svelte';
	import { api } from '#lib/client/api.ts';
	import { compressImage } from '#lib/client/compress.ts';

	export type UploadedImage = { key: string; alt: string; ai: boolean; preview: string };
	type Props = { images?: UploadedImage[]; max?: number };
	let { images = $bindable([]), max = 4 }: Props = $props();

	let busy = $state(false);
	let error = $state<string | null>(null);
	let input = $state<HTMLInputElement>();

	async function add(files: File[]) {
		error = null;
		const room = max - images.length;
		if (room <= 0) return void (error = `Up to ${max} images.`);
		busy = true;
		for (const file of files.slice(0, room)) {
			if (!/^image\/(png|jpeg|webp|gif|heic|heif|avif)$/.test(file.type)) {
				error = 'Use a PNG, JPEG or WebP image.';
				continue;
			}
			const blob = await compressImage(file).catch(() => null);
			if (!blob) {
				error = 'That image is over 200 KB after compression. Try a smaller one.';
				continue;
			}
			const res = await api<{ key: string }>('/upload', {
				raw: blob,
				headers: { 'content-type': blob.type }
			});
			if (!res.ok) {
				error = res.message;
				continue;
			}
			images = [
				...images,
				{ key: res.data.key, alt: '', ai: false, preview: URL.createObjectURL(blob) }
			];
		}
		busy = false;
	}

	function remove(i: number) {
		URL.revokeObjectURL(images[i]!.preview);
		images = images.filter((_, j) => j !== i);
	}

	function ondrop(e: DragEvent) {
		e.preventDefault();
		void add(Array.from(e.dataTransfer?.files ?? []));
	}
</script>

<svelte:window
	onpaste={(e) => {
		const files = Array.from(e.clipboardData?.files ?? []).filter((f) =>
			f.type.startsWith('image/')
		);
		if (files.length) void add(files);
	}}
/>

<section class="uploader" aria-label="Images">
	{#if images.length < max}
		<button
			type="button"
			class="drop"
			disabled={busy}
			ondragover={(e) => e.preventDefault()}
			{ondrop}
			onclick={() => input?.click()}
		>
			<ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />
			{busy ? 'Compressing…' : `Add images (${images.length}/${max})`}
		</button>
		<input
			bind:this={input}
			type="file"
			accept="image/png,image/jpeg,image/webp"
			multiple
			hidden
			onchange={(e) => {
				void add(Array.from(e.currentTarget.files ?? []));
				e.currentTarget.value = '';
			}}
		/>
	{/if}
	<p class="note">Only upload images you have the right to share.</p>
	{#if error}<p class="error" role="alert">{error}</p>{/if}

	{#each images as img, i (img.key)}
		<div class="item">
			<img src={img.preview} alt="" />
			<div class="fields">
				<TextField label="Alt text" bind:value={img.alt} maxlength={250} required />
				<Toggle bind:checked={img.ai}>AI-generated or AI-edited</Toggle>
			</div>
			<button
				type="button"
				class="remove"
				aria-label="Remove image {i + 1}"
				onclick={() => remove(i)}
			>
				<X size={20} strokeWidth={1.5} />
			</button>
		</div>
	{/each}
</section>

<style>
	.uploader {
		display: grid;
		gap: var(--space-3);
	}

	.drop {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		min-height: 88px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		background: var(--well);
		color: var(--muted);
		font: inherit;
		cursor: pointer;
	}

	.drop:hover {
		background: var(--hover);
	}

	.drop:active {
		background: var(--pressed);
	}

	.drop:focus-visible,
	.remove:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.note {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-secondary);
	}

	.item {
		display: grid;
		grid-template-columns: 72px 1fr auto;
		gap: var(--space-3);
		align-items: start;
	}

	img {
		width: 72px;
		height: 72px;
		object-fit: cover;
		border-radius: var(--radius-input);
	}

	.fields {
		display: grid;
		gap: var(--space-2);
	}

	.remove {
		display: inline-grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.remove:hover {
		background: var(--hover);
	}

	.remove:active {
		background: var(--pressed);
	}
</style>
