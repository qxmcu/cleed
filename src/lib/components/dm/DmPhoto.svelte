<!--
  A chat photo or uploaded GIF. Chat image links are signed and run out after an hour or two, so
  an old chat left open, or one scrolled back through, would otherwise show broken images. This
  asks the chat for a fresh link shortly before the old one expires, and again if loading fails;
  a quiet frame shows while it waits. If the photo can no longer be shown (deleted or expired),
  its description shows instead, never a broken image.
-->
<script lang="ts">
	import TapGif from '../TapGif.svelte';

	let {
		src,
		alt,
		gif,
		refresh
	}: {
		src: string;
		alt: string;
		gif: boolean;
		refresh: () => Promise<string | null>;
	} = $props();

	// Ask for a new link this long before the old one runs out.
	const EARLY_MS = 2 * 60_000;

	let waiting = $state(false);
	// The newest link this photo was given (the chat also writes it into the message).
	let fresh = $state<string | null>(null);
	let gone = $state(false);
	// The src that already failed once after a refresh (stops a loop on a broken file).
	let failedSrc: string | null = null;

	const expiresAt = (url: string) => {
		const e = Number(new URL(url, 'https://x.invalid').searchParams.get('e'));
		return Number.isFinite(e) && e > 0 ? e * 1000 : Infinity;
	};
	const current = $derived(fresh && expiresAt(fresh) > expiresAt(src) ? fresh : src);

	async function renew() {
		if (waiting) return;
		waiting = true;
		const next = await refresh();
		waiting = false;
		if (next) fresh = next;
		else gone = true;
	}

	// Renew before the link runs out (and straight away if it already has).
	$effect(() => {
		const left = expiresAt(current) - Date.now() - EARLY_MS;
		if (left === Infinity) return;
		if (left <= 0) {
			void renew();
			return;
		}
		const t = setTimeout(() => void renew(), Math.min(left, 2 ** 31 - 1));
		return () => clearTimeout(t);
	});

	const stale = $derived(expiresAt(current) <= Date.now());

	function onerror() {
		if (failedSrc === current) {
			gone = true;
			return;
		}
		failedSrc = current;
		void renew();
	}
</script>

{#if gone}
	<p class="gone">Photo: {alt || 'unavailable'}</p>
{:else if waiting || stale}
	<span class="dm-photo waiting" role="img" aria-label={alt || 'Photo'}></span>
{:else if gif}
	<TapGif class="dm-photo" src={current} {alt} width={240} height={240} {onerror} />
{:else}
	<img class="dm-photo" src={current} {alt} width="240" height="240" loading="lazy" {onerror} />
{/if}

<style>
	.waiting {
		display: block;
	}

	.gone {
		margin: 0;
		color: var(--muted);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
