<!--
  Share sheet: copy link (toast "Link copied"), X, LinkedIn, Bluesky, WhatsApp as plain
  outbound links (no third-party scripts), and native share on phones when available.
-->
<script lang="ts">
	import { Link, Share2 } from '@lucide/svelte';
	import Dialog from './Dialog.svelte';
	import { toast } from './toast.svelte.ts';

	type Props = { open?: boolean; url: string; title: string };
	let { open = $bindable(false), url, title }: Props = $props();

	const canNative = $derived(typeof navigator !== 'undefined' && 'share' in navigator);
	const enc = encodeURIComponent;
	const targets = $derived([
		{ id: 'x', label: 'X', href: `https://x.com/intent/post?text=${enc(title)}&url=${enc(url)}` },
		{
			id: 'linkedin',
			label: 'LinkedIn',
			href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}`
		},
		{
			id: 'bluesky',
			label: 'Bluesky',
			href: `https://bsky.app/intent/compose?text=${enc(`${title} ${url}`)}`
		},
		{ id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${enc(`${title} ${url}`)}` }
	]);

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			toast('success', 'Link copied');
			open = false;
		} catch {
			toast('error', 'Couldn’t copy. Long-press the link to copy it.');
		}
	}
	async function native() {
		try {
			await navigator.share({ title, url });
			open = false;
		} catch {
			/* the person cancelled the share sheet: nothing to do */
		}
	}
</script>

<Dialog bind:open title="Share" variant="form" size="sm">
	<div class="list">
		<button type="button" class="item" onclick={copy}>
			<Link size={20} strokeWidth={1.5} />Copy link
		</button>
		{#if canNative}
			<button type="button" class="item" onclick={native}>
				<Share2 size={20} strokeWidth={1.5} />More options
			</button>
		{/if}
		{#each targets as t (t.id)}
			<a class="item" href={t.href} target="_blank" rel="noopener noreferrer">{t.label}</a>
		{/each}
	</div>
	<p class="url">{url}</p>
</Dialog>

<style>
	.list {
		display: grid;
		gap: var(--space-1);
	}

	.item {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-secondary);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
	}

	.item:hover {
		background: var(--hover);
	}

	.item:active {
		background: var(--pressed);
	}

	.url {
		margin: var(--space-3) 0 0;
		color: var(--muted);
		font-size: var(--text-caption);
		overflow-wrap: anywhere;
	}
</style>
