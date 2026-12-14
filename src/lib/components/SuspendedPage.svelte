<!-- Suspended / banned: reason category, date, appeal button, export-your-data link. -->
<script lang="ts">
	import Illustration from './Illustration.svelte';
	import Button from './Button.svelte';

	type Props = {
		kind: 'suspended' | 'banned';
		reason: string;
		since: string;
		until?: string | null;
		appealHref: string;
		exportHref: string;
	};
	let { kind, reason, since, until = null, appealHref, exportHref }: Props = $props();
</script>

<section class="system" aria-labelledby="suspended-title">
	<Illustration name="suspended" size="md" />
	<h1 id="suspended-title">
		{kind === 'banned' ? 'This account is banned' : 'This account is suspended'}
	</h1>
	<dl>
		<dt>Reason</dt>
		<dd>{reason}</dd>
		<dt>Since</dt>
		<dd>{since}</dd>
		{#if until}<dt>Until</dt>
			<dd>{until}</dd>{/if}
	</dl>
	<p class="text">
		You can appeal. Cleed currently has one admin, so the same person may review it, with a written
		reason shown in the public modlog.
	</p>
	<div class="actions">
		<Button variant="primary" href={appealHref}>Appeal</Button>
		<Button href={exportHref}>Export your data</Button>
	</div>
</section>

<style>
	.system {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-7) var(--space-4);
		text-align: center;
	}

	h1 {
		margin: var(--space-3) 0 0;
		font-size: var(--text-section);
	}

	dl {
		display: grid;
		grid-template-columns: auto auto;
		gap: var(--space-1) var(--space-4);
		margin: 0;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		font-size: var(--text-secondary);
		text-align: left;
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
	}

	.text {
		max-width: 420px;
		margin: 0;
		color: var(--muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2);
	}
</style>
