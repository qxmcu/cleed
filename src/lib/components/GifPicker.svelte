<!--
  GIF picker: the Cleed-hosted GIF set (searchable, 25 per page), plus "Upload a GIF" where the
  context allows uploads (not in chats with under-18s). States: loading, empty, error, results.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import Dialog from './Dialog.svelte';
	import TextField from './TextField.svelte';
	import Button from './Button.svelte';
	import Spinner from './Spinner.svelte';
	import Tabs from './Tabs.svelte';
	import { api } from '#lib/client/api.ts';

	export type PickedGif = { key: string; title: string; url: string | null };
	type Item = PickedGif & { width: number; height: number };
	type Props = {
		open?: boolean;
		allowUpload?: boolean;
		/** 'dm' for chats: the upload is deleted after 30 days and can't be reused publicly. */
		purpose?: 'dm' | 'public';
		/** GIPHY search is available (GIPHY_API_KEY set). */
		giphy?: boolean;
		/** The Cleed GIF set is available (uploads on). */
		library?: boolean;
		/** A chat with an under-18: GIPHY results rated G only. */
		teenChat?: boolean;
		onpick: (gif: PickedGif) => void;
	};
	let {
		open = $bindable(false),
		allowUpload = false,
		purpose = 'public',
		giphy = false,
		library = true,
		teenChat = false,
		onpick
	}: Props = $props();
	// svelte-ignore state_referenced_locally
	let source = $state<'giphy' | 'cleed'>(giphy ? 'giphy' : 'cleed');

	let q = $state('');
	let items = $state<Item[]>([]);
	let cursor = $state<string | null>(null);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let uploading = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function load(reset: boolean) {
		loading = true;
		error = null;
		const more = !reset && cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
		const path = source === 'giphy' ? `/gifs/giphy?teen=${teenChat ? 1 : 0}&q=` : '/gifs?q=';
		const res = await api<{ items: Item[]; nextCursor: string | null }>(
			`${path}${encodeURIComponent(q)}${more}`
		);
		loading = false;
		if (!res.ok) return void (error = res.message);
		items = reset ? res.data.items : [...items, ...res.data.items];
		cursor = res.data.nextCursor;
	}

	// Loads when opened, and again 300 ms after the search text stops changing.
	$effect(() => {
		if (!open) return;
		void q;
		void source;
		clearTimeout(timer);
		timer = setTimeout(() => void untrack(() => load(true)), 300);
		return () => clearTimeout(timer);
	});

	async function upload(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!file) return;
		if (file.type !== 'image/gif') return void (error = 'Pick a .gif file.');
		if (file.size > 200 * 1024) return void (error = 'GIFs must be 200 KB or smaller.');
		uploading = true;
		const res = await api<{ key: string }>(
			`/upload?kind=gif${purpose === 'dm' ? '&purpose=dm' : ''}`,
			{
				raw: file,
				headers: { 'content-type': 'image/gif' }
			}
		);
		uploading = false;
		if (!res.ok) return void (error = res.message);
		open = false;
		onpick({ key: res.data.key, title: 'GIF', url: URL.createObjectURL(file) });
	}
</script>

<Dialog bind:open title="Add a GIF" size="lg">
	{#if giphy && library}
		<Tabs
			variant="segmented"
			label="GIF source"
			bind:active={source}
			tabs={[
				{ id: 'giphy', label: 'GIPHY' },
				{ id: 'cleed', label: 'Cleed set' }
			]}
		/>
	{/if}
	<TextField label="Search GIFs" hideLabel kind="search" placeholder="Search GIFs" bind:value={q} />
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	{#if loading && !items.length}
		<p class="state" role="status"><Spinner /> Loading GIFs…</p>
	{:else if !items.length && !error}
		<p class="state">
			{q
				? 'No GIFs match that.'
				: source === 'giphy'
					? 'No GIFs right now.'
					: 'No GIFs in the Cleed set yet.'}
		</p>
	{:else}
		<ul class="grid" aria-label="GIFs">
			{#each items as g (g.key)}
				<li>
					<button
						type="button"
						class="gif"
						onclick={() => {
							open = false;
							onpick(g);
						}}
					>
						{#if g.url}
							<img src={g.url} alt={g.title} width={g.width} height={g.height} loading="lazy" />
						{:else}
							<span>{g.title}</span>
						{/if}
					</button>
				</li>
			{/each}
		</ul>
		{#if cursor}
			<Button variant="ghost" {loading} onclick={() => load(false)}>More GIFs</Button>
		{/if}
	{/if}
	{#if source === 'giphy'}<p class="attribution">Powered by GIPHY</p>{/if}
	{#if allowUpload}
		<label class="upload">
			<input type="file" accept="image/gif" onchange={upload} disabled={uploading} />
			<span>{uploading ? 'Uploading…' : 'Upload your own GIF (200 KB max)'}</span>
		</label>
	{/if}
</Dialog>

<style>
	.attribution {
		margin: 0 0 var(--space-2);
		font-size: var(--text-caption);
		color: var(--muted);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
		gap: var(--space-2);
		margin: var(--space-3) 0;
		padding: 0;
		list-style: none;
		max-height: 50vh;
		overflow-y: auto;
	}

	.gif {
		display: grid;
		place-items: center;
		width: 100%;
		aspect-ratio: 1;
		min-height: var(--tap);
		padding: 0;
		border: 0;
		border-radius: var(--radius-card);
		background: var(--fill);
		color: var(--paper);
		overflow: hidden;
		cursor: pointer;
	}

	.gif:hover {
		background: var(--hover);
	}

	.gif img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}

	.state {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--muted);
	}

	.error {
		color: var(--terracotta-text);
	}

	.upload {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-4);
		border-radius: var(--radius-button);
		background: var(--fill);
		cursor: pointer;
	}

	.upload:hover {
		background: var(--hover);
	}

	.upload:focus-within {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.upload input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}
</style>
