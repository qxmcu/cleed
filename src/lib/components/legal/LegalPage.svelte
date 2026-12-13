<!-- A policy page: title, version, effective date, draft banner, body, changelog link. -->
<script lang="ts">
	import Markdown from '#lib/components/Markdown.svelte';
	import type { LegalDoc } from '#lib/server/legal.ts';

	let { doc, base }: { doc: LegalDoc; base: string } = $props();
	const date = (d: string) =>
		new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});
</script>

<svelte:head>
	<title>{doc.title} · cleed.</title>
	<meta name="description" content={doc.summary} />
</svelte:head>

<article class="legal" aria-labelledby="legal-title">
	<p class="back"><a href="/legal">All policies</a></p>
	<h1 id="legal-title">{doc.title}</h1>
	<p class="meta">
		Version {doc.version} · Effective {date(doc.effective)} ·
		<a href="{base}/changes">What changed</a>
	</p>
	{#if doc.draft}
		<p class="draft" role="note">DRAFT — needs legal review</p>
	{/if}
	<p class="summary">{doc.summary}</p>
	<Markdown html={doc.html} />
</article>

<style>
	.legal {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4) 0 var(--space-7);
		max-width: var(--max-text);
		min-width: 0;
	}

	.back,
	.meta,
	.summary,
	.draft {
		margin: 0;
	}

	.back a,
	.meta a {
		display: inline-flex;
		min-height: 44px;
		align-items: center;
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.meta {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.draft {
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--raised);
		color: var(--ochre-text);
		font-weight: 600;
	}

	.summary {
		font-weight: 500;
	}
</style>
