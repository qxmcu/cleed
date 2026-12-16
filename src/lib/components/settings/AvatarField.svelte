<!--
  Settings › Profile: avatar upload (build-spec › Settings: "Avatar upload (crop to square)").
  The picture is centre-cropped to a 400 px square and compressed in the browser, sent to
  /api/upload, then saved on the profile. Remove goes back to the initials.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { ImagePlus, Trash2 } from '@lucide/svelte';
	import Avatar from '../Avatar.svelte';
	import Button from '../Button.svelte';
	import { api } from '#lib/client/api.ts';
	import { squareLogo } from '#lib/client/compress.ts';

	type Props = { name: string; src: string | null };
	let { name, src }: Props = $props();

	let busy = $state(false);
	let error = $state<string | null>(null);
	let status = $state<string | null>(null);
	let input = $state<HTMLInputElement>();

	async function pick(file: File | undefined) {
		if (!file) return;
		error = null;
		status = null;
		if (!/^image\/(png|jpeg|webp|heic|heif|avif)$/.test(file.type))
			return void (error = 'Use a PNG, JPEG or WebP image.');
		busy = true;
		try {
			const blob = await squareLogo(file, 400).catch(() => null);
			if (!blob) return void (error = 'That picture is too large. Try a smaller one.');
			const up = await api<{ key: string }>('/upload', {
				raw: blob,
				headers: { 'content-type': blob.type }
			});
			if (!up.ok) return void (error = up.message);
			const saved = await api('/me/profile', { method: 'PATCH', body: { avatar: up.data.key } });
			if (!saved.ok) return void (error = saved.message);
			status = 'Profile photo saved.';
			await invalidateAll();
		} finally {
			busy = false;
		}
	}

	async function remove() {
		error = null;
		busy = true;
		const res = await api('/me/profile', { method: 'PATCH', body: { avatar: null } });
		busy = false;
		if (!res.ok) return void (error = res.message);
		status = 'Profile photo removed.';
		await invalidateAll();
	}
</script>

<div class="avatar-field">
	<Avatar {name} {src} size={96} frame decorative />
	<div class="actions">
		<p class="label">Profile photo</p>
		<div class="buttons">
			<Button size="sm" variant="secondary" disabled={busy} onclick={() => input?.click()}>
				<ImagePlus size={16} strokeWidth={1.5} aria-hidden="true" />
				{busy ? 'Saving…' : src ? 'Change photo' : 'Upload photo'}
			</Button>
			{#if src}
				<Button size="sm" variant="ghost" disabled={busy} onclick={remove}>
					<Trash2 size={16} strokeWidth={1.5} aria-hidden="true" /> Remove
				</Button>
			{/if}
		</div>
		<p class="note">
			Cropped to a square from the centre. Only upload a photo you have the right to share.
		</p>
		<input
			bind:this={input}
			type="file"
			accept="image/png,image/jpeg,image/webp"
			hidden
			aria-label="Choose a profile photo"
			onchange={(e) => {
				void pick(e.currentTarget.files?.[0]);
				e.currentTarget.value = '';
			}}
		/>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		{#if status}<p class="status" role="status">{status}</p>{/if}
	</div>
</div>

<style>
	.avatar-field {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-4);
		margin-block: var(--space-4);
	}

	.actions {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.label {
		margin: 0;
		font-weight: 600;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.note,
	.status {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
		font-size: var(--text-caption);
	}
</style>
