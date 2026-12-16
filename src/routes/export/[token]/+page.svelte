<!--
  Data export download (/export/:token, Key user flow 11). The owner opens the link while signed
  in; the browser fetches each section page by page and builds the ZIP itself (profile, posts and
  builds as JSON and Markdown, comments, feedback given and received, feedback form answers
  sent, feedback forms made with their answers, settings and consents).
  Files stay on the device; nothing is stored on the server.
-->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import { api } from '#lib/client/api.ts';
	import { zip } from '#lib/client/zip.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const SECTIONS = [
		'profile',
		'posts',
		'comments',
		'feedback_given',
		'feedback_received',
		'form_answers',
		'forms',
		'settings'
	] as const;
	let phase = $state<'idle' | 'working' | 'done' | 'error'>('idle');
	let step = $state(0);
	let error = $state<string | null>(null);

	type Post = { id: string; type: string; title: string | null; body: string; created_at: number };

	async function run() {
		phase = 'working';
		error = null;
		step = 0;
		const files: { name: string; text: string }[] = [];
		for (const section of SECTIONS) {
			const items: unknown[] = [];
			let cursor: string | null = null;
			do {
				const q: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
				const res = await api<{ items: unknown[]; next: string | null }>(
					`/me/export/${data.token}/${section}${q}`
				);
				if (!res.ok) {
					phase = 'error';
					error = res.message;
					return;
				}
				items.push(...res.data.items);
				cursor = res.data.next;
			} while (cursor);
			files.push({ name: `${section}.json`, text: JSON.stringify(items, null, 2) });
			if (section === 'posts')
				for (const p of items as Post[])
					files.push({
						name: `posts/${new Date(p.created_at).toISOString().slice(0, 10)}-${p.id}.md`,
						text: `# ${p.title ?? p.type}\n\n${p.body}\n`
					});
			step++;
		}
		files.push({
			name: 'README.txt',
			text: `Cleed data export for @${data.handle}, made ${new Date().toISOString()}.\nEach .json file is one section; posts/ has each post as Markdown.\n`
		});
		const blob = zip(files);
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = `cleed-${data.handle}-${new Date().toISOString().slice(0, 10)}.zip`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
		phase = 'done';
	}
</script>

<svelte:head>
	<title>Download your data · Cleed</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="wrap">
	<h1>Download your data</h1>
	{#if phase === 'error'}
		<EmptyState title="Couldn’t build the export" text={error ?? ''}>
			{#snippet action()}<Button onclick={run}>Try again</Button>{/snippet}
		</EmptyState>
	{:else}
		<p class="muted">
			The ZIP is built on this device from your posts, builds, comments, feedback, settings and
			consent records. Keep it somewhere safe.
		</p>
		{#if phase === 'working'}
			<ProgressBar step={Math.max(1, step)} total={SECTIONS.length} />
		{:else if phase === 'done'}
			<p role="status">
				Your download has started. <button class="link" onclick={run}>Download again</button>
			</p>
		{:else}
			<Button variant="primary" onclick={run} needsNetwork>Download ZIP</Button>
		{/if}
	{/if}
</div>

<style>
	.wrap {
		display: grid;
		gap: var(--space-4);
		max-width: 560px;
		margin: 0 auto;
		padding: var(--space-5) 0 var(--space-7);
		justify-items: start;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	.muted {
		color: var(--muted);
		margin: 0;
	}

	.link {
		background: none;
		border: 0;
		padding: 0;
		min-height: 44px;
		color: var(--accent-text);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
</style>
