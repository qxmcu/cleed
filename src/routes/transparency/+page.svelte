<!-- The monthly transparency report: the versioned policy text plus the live counts. -->
<script lang="ts">
	import LegalPage from '#lib/components/legal/LegalPage.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const ACTIONS: Record<string, string> = {
		remove: 'Removed',
		hold: 'Held for review',
		approve: 'Approved',
		nudge: 'Warnings (no strike)',
		warn: 'Strike 1: warning',
		mute_24h: 'Strike 2: 24-hour mute',
		suspend_7d: 'Strike 3: 7-day suspension',
		ban_b: 'Bans after strikes',
		ban_a: 'Immediate bans (Track A)',
		emergency_hide: 'Emergency hides',
		mark_mature: 'Marked Mature',
		fix_flair: 'Flair fixed',
		lock: 'Threads locked'
	};
	const KINDS: Record<string, string> = {
		general: 'Other grievances',
		prohibited_content: 'Prohibited content complaints',
		intimate_or_impersonation: 'Intimate images and impersonation',
		copyright: 'Copyright notices',
		court_or_government: 'Court orders and government notices',
		information_request: 'Information requests',
		cert_in_incident: 'CERT-In incidents'
	};
	const monthName = (m: string) =>
		new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});
</script>

<LegalPage doc={data.doc} base="/legal/transparency" />

<section class="report" aria-labelledby="figures">
	<h2 id="figures">Figures</h2>
	{#if !data.months}
		<p class="muted">Couldn’t load the figures right now. Try again later.</p>
	{:else}
		{#each data.months as m (m.month)}
			<div class="month">
				<h3>{monthName(m.month)}</h3>
				{#if !Object.keys(m.actions).length && !m.grievances.length}
					<p class="muted">Nothing to report.</p>
				{:else}
					<dl>
						{#each Object.entries(m.actions) as [action, n] (action)}
							<dt>{ACTIONS[action] ?? action.replaceAll('_', ' ')}</dt>
							<dd>{n}</dd>
						{/each}
						<dt>Actions that started from an AI flag</dt>
						<dd>{m.aiFlagged}</dd>
						<dt>AI-flagged actions overturned on appeal</dt>
						<dd>{m.aiOverturned}</dd>
						<dt>All actions overturned on appeal</dt>
						<dd>{m.appealsOverturned}</dd>
						<dt>AI labels appealed</dt>
						<dd>{m.aiLabelAppeals ?? 0}</dd>
						<dt>AI labels overturned on appeal</dt>
						<dd>{m.aiLabelsOverturned ?? 0}</dd>
						{#each m.grievances as g (g.kind)}
							<dt>{KINDS[g.kind] ?? g.kind}</dt>
							<dd>{g.received} received, {g.resolved} resolved</dd>
						{/each}
					</dl>
				{/if}
			</div>
		{/each}
	{/if}
</section>

<style>
	.report {
		display: grid;
		gap: var(--space-4);
		max-width: 720px;
		margin: var(--space-6) auto var(--space-7);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		font-size: var(--text-small-heading);
		margin: 0 0 var(--space-2);
	}

	.month {
		padding: var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	dl {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: var(--space-1) var(--space-3);
		margin: 0;
	}

	dd {
		margin: 0;
		text-align: right;
	}

	.muted {
		color: var(--muted);
		margin: 0;
	}
</style>
