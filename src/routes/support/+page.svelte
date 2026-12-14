<!--
  Support Cleed: a UPI payment that goes straight to the maintainer (QR, UPI ID with copy, and a
  button that opens a UPI app on phones), then free ways to help: star the repo, share Cleed,
  stay active. Cleed never handles the payment.
-->
<script lang="ts">
	import { Copy, Heart, Share2, Star, Sparkles } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import ShareSheet from '#lib/components/ShareSheet.svelte';
	import UpiQr from '#lib/components/support/UpiQr.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { REPO_URL, UPI_ID, UPI_LINK } from '#lib/shared/support.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let shareOpen = $state(false);
	const description =
		'Cleed is free and open source, built and run by one maintainer. Here’s how to help keep it going.';

	async function copyId() {
		try {
			await navigator.clipboard.writeText(UPI_ID);
			toast('success', 'UPI ID copied');
		} catch {
			toast('error', 'Couldn’t copy. Select the UPI ID and copy it instead.');
		}
	}
</script>

<svelte:head>
	<title>Support Cleed · cleed.</title>
	<meta name="description" content={description} />
	<link rel="canonical" href={data.canonical} />
</svelte:head>

<article class="support" aria-labelledby="support-h">
	<header>
		<Heart size={32} strokeWidth={1.5} aria-hidden="true" />
		<h1 id="support-h">Support Cleed</h1>
		<p>{description}</p>
	</header>

	<section class="card upi" aria-labelledby="upi-h">
		<div class="qr-wrap"><UpiQr /></div>
		<div class="upi-text">
			<h2 id="upi-h">UPI payment, directly to the maintainer</h2>
			<p class="muted">
				Scan with any UPI app (Google Pay, PhonePe, Paytm, BHIM) and pick any amount. The money goes
				straight to the maintainer’s account. Cleed doesn’t process or store payments.
			</p>
			<div class="id-row">
				<span class="label muted">UPI ID</span>
				<code class="id">{UPI_ID}</code>
				<Button size="sm" variant="ghost" onclick={copyId}>
					{#snippet icon()}<Copy size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
					Copy
				</Button>
			</div>
			<div class="pay"><Button variant="primary" href={UPI_LINK}>Pay with a UPI app</Button></div>
			<p class="note muted">UPI works with Indian bank accounts.</p>
		</div>
	</section>

	<section class="card" aria-labelledby="free-h">
		<h2 id="free-h">Can’t pay? These help just as much</h2>
		<ul class="ways">
			<li>
				<Star size={20} strokeWidth={1.5} aria-hidden="true" />
				<div>
					<a href={REPO_URL} rel="noopener" target="_blank">Star the repo on GitHub</a>
					<p class="muted">Stars help other builders find Cleed.</p>
				</div>
			</li>
			<li>
				<Share2 size={20} strokeWidth={1.5} aria-hidden="true" />
				<div>
					<button type="button" class="link" onclick={() => (shareOpen = true)}>
						Share Cleed with friends
					</button>
					<p class="muted">Tell a classmate or a builder friend about it.</p>
				</div>
			</li>
			<li>
				<Sparkles size={20} strokeWidth={1.5} aria-hidden="true" />
				<div>
					<a href="/new">Stay active</a>
					<p class="muted">Post your builds, give feedback and join the discussions.</p>
				</div>
			</li>
		</ul>
		<p class="thanks">Every bit of it is much appreciated. Thank you.</p>
	</section>
</article>

<ShareSheet
	bind:open={shareOpen}
	url={data.origin}
	title="Cleed: a home for student and indie builders"
/>

<style>
	.support {
		display: grid;
		gap: var(--space-5);
		max-width: var(--max-text);
		padding: var(--space-4) 0 var(--space-7);
	}

	header {
		display: grid;
		gap: var(--space-2);
		color: var(--paper);
	}

	header :global(svg) {
		color: var(--terracotta-text);
	}

	h1,
	h2 {
		margin: 0;
		font-family: var(--font-heading);
	}

	h1 {
		font-size: var(--text-page-title);
	}

	h2 {
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
	}

	.card {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-5);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.upi {
		justify-items: center;
		text-align: center;
	}

	.qr-wrap {
		width: min(100%, 240px);
	}

	.upi-text {
		display: grid;
		gap: var(--space-3);
		justify-items: center;
	}

	.id-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
	}

	.label {
		font-size: var(--text-caption);
	}

	.id {
		padding: var(--space-1) var(--space-2);
		border-radius: var(--radius-input);
		background: var(--fill);
		font-family: var(--font-code);
		font-size: var(--text-secondary);
		user-select: all;
	}

	.note {
		font-size: var(--text-caption);
	}

	.ways {
		display: grid;
		gap: var(--space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.ways li {
		display: grid;
		grid-template-columns: 20px 1fr;
		gap: var(--space-3);
		align-items: start;
	}

	.ways li > :global(svg) {
		margin-top: 2px;
		color: var(--muted);
	}

	.ways div {
		display: grid;
		gap: var(--space-1);
	}

	.ways a,
	.link {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		margin: calc((var(--tap) - 1.5em) / -2) 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--paper);
		font: inherit;
		font-weight: 600;
		text-align: left;
		text-decoration: underline;
		text-underline-offset: 3px;
		cursor: pointer;
	}

	.link:focus-visible,
	.ways a:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.thanks {
		font-weight: 600;
	}

	@media (width >= 768px) {
		.upi {
			grid-template-columns: auto 1fr;
			place-items: center start;
			text-align: left;
		}

		.upi-text,
		.id-row {
			justify-items: start;
			justify-content: start;
		}

		/* The UPI app button is for phones; on wider screens the QR is scanned with a phone. */
		.pay {
			display: none;
		}
	}
</style>
