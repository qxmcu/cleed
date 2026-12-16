<!--
  Admin › GIFs: the Cleed-hosted GIF set. Admins upload a GIF (≤ 200 KB), give it a title and
  search tags, and can take it out of the set. Members pick these GIFs in comments and chats;
  in chats with under-18s they are the only GIFs allowed. States: uploads off, empty, list,
  error.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import AdminNav from '#lib/components/mod/AdminNav.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let file = $state<File | null>(null);
	let title = $state('');
	let tags = $state('');
	let busy = $state(false);
	let error = $state<string | null>(null);

	function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const f = input.files?.[0] ?? null;
		error = null;
		if (f && f.type !== 'image/gif' && f.type !== 'image/webp') {
			error = 'Pick a .gif or animated .webp file.';
			input.value = '';
			return;
		}
		if (f && f.size > 200 * 1024) {
			error = 'GIFs must be 200 KB or smaller.';
			input.value = '';
			return;
		}
		file = f;
	}

	async function add(e: SubmitEvent) {
		e.preventDefault();
		if (!file) return void (error = 'Pick a GIF first.');
		busy = true;
		error = null;
		const up = await api<{ key: string }>(
			file.type === 'image/gif' ? '/upload?kind=gif' : '/upload',
			{
				raw: file,
				headers: { 'content-type': file.type }
			}
		);
		if (!up.ok) {
			busy = false;
			return void (error = up.message);
		}
		const res = await api('/admin/gifs', {
			method: 'POST',
			body: { key: up.data.key, title, tags }
		});
		busy = false;
		if (!res.ok) return void (error = res.message);
		file = null;
		title = '';
		tags = '';
		(e.currentTarget as HTMLFormElement).reset();
		toast('success', 'Added to the GIF set.');
		await invalidateAll();
	}

	async function remove(key: string) {
		const res = await api(`/admin/gifs/${key}`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		toast('success', 'Taken out of the GIF set.');
		await invalidateAll();
	}
</script>

<svelte:head><title>GIFs · Admin · Cleed</title></svelte:head>

<section class="gifs">
	<h1>GIFs</h1>
	<AdminNav current="gifs" />

	{#if !data.uploads}
		<p class="note" role="status">Uploads are off. Turn on R2 and UPLOADS_ENABLED to add GIFs.</p>
	{:else}
		<form class="add" onsubmit={add}>
			<label class="file">
				<span>GIF file (≤ 200 KB)</span>
				<input type="file" accept="image/gif,image/webp" onchange={pick} />
			</label>
			<TextField label="Title" bind:value={title} />
			<TextField label="Search tags (comma separated)" bind:value={tags} />
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<Button variant="primary" type="submit" loading={busy} needsNetwork>Add to the set</Button>
		</form>
	{/if}

	{#if !data.gifs.items.length}
		<EmptyState
			illustration="empty-feed"
			title="No GIFs yet."
			text="GIFs added here show in the GIF picker."
		/>
	{:else}
		<ul class="grid" aria-label="GIF set">
			{#each data.gifs.items as g (g.key)}
				<li>
					{#if g.url}<img src={g.url} alt={g.title} loading="lazy" />{/if}
					<span class="title">{g.title}</span>
					<Button size="sm" variant="danger" onclick={() => remove(g.key)}>Remove</Button>
				</li>
			{/each}
		</ul>
		{#if data.gifs.nextCursor}
			<Button href={`/admin/gifs?cursor=${data.gifs.nextCursor}`}>Older GIFs</Button>
		{/if}
	{/if}
</section>

<style>
	.gifs {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--text-section);
	}

	.add {
		display: grid;
		gap: var(--space-3);
		max-width: 32rem;
	}

	.file {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-secondary);
	}

	.file input {
		min-height: var(--tap);
	}

	.file input:focus-visible {
		outline: var(--focus-ring);
	}

	.note,
	.error {
		margin: 0;
		font-size: var(--text-secondary);
		color: var(--muted);
	}

	.error {
		color: var(--danger-text);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(9rem, 1fr));
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.grid li {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-2);
		border-radius: var(--radius-card);
		background: var(--fill);
	}

	.grid img {
		width: 100%;
		aspect-ratio: 1;
		object-fit: cover;
		border-radius: var(--radius-card);
	}

	.title {
		font-size: var(--text-caption);
		overflow-wrap: anywhere;
	}
</style>
