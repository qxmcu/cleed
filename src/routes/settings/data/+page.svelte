<!--
  Settings › Your data (build-spec › Settings; Key user flow 11; Legal checkpoints 4, 5, 10, 11,
  16): request an export (link valid 7 days, shown here and sent to the bell and email), every
  consent record with Withdraw next to each optional one, and the Terms and Privacy versions
  accepted.
-->
<script lang="ts">
	import { istDate } from '#lib/shared/format.ts';
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import Reauth from '#lib/components/settings/Reauth.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const LABELS: Record<string, string> = {
		terms: 'Terms of Service',
		privacy_core: 'Consent notice (data needed to run your account)',
		age_declaration: 'Real date of birth',
		personalisation: 'Learn from what I read',
		mature_content: 'Show Mature posts',
		parent_consent: 'Parent or guardian consent',
		content_ack: 'Content notice (first post)',
		builder_fetch: 'Builder check of your public profile',
		connection_telegram: 'Telegram notifications',
		connection_discord: 'Discord notifications',
		push: 'Push notifications',
		moderator_agreement: 'Moderator Agreement',
		career_import: 'LinkedIn import'
	};

	let link = $state<{ url: string; expiresAt: number } | null>(null);
	let busy = $state<string | null>(null);

	async function requestExport() {
		busy = 'export';
		const res = await api<{ url: string; expiresAt: number }>('/me/export', { body: {} });
		busy = null;
		if (!res.ok) return toast('error', res.message);
		link = res.data;
		await invalidateAll();
	}

	async function withdraw(type: string) {
		busy = type;
		const res = await api(`/me/consents/${type}/withdraw`, { body: {} });
		busy = null;
		if (!res.ok) return toast('error', res.message);
		toast('success', 'Withdrawn');
		await invalidateAll();
	}
</script>

<svelte:head><title>Your data · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Your data</h2>

	<div class="card" aria-labelledby="export-h">
		<h3 id="export-h">Export your data</h3>
		<p class="muted">
			Your profile, posts, builds, comments, feedback given and received, settings and consent
			records, as JSON and Markdown in one ZIP. The link is valid for 7 days.
		</p>
		{#if link}
			<p role="status">
				Your export is ready. <a href={link.url}>Open the download page</a>. The link is also in
				your notifications and email.
			</p>
		{:else if data.reauthUntil}
			<Button variant="primary" loading={busy === 'export'} onclick={requestExport} needsNetwork>
				Request export
			</Button>
		{:else}
			<Reauth providers={data.providers} back="data" mismatch={data.mismatch} />
		{/if}
		{#if data.exports.length}
			<ul class="list">
				{#each data.exports as e (e.id)}
					<li>
						Requested <RelativeTime at={e.createdAt} />,
						{e.expiresAt > Date.now() ? 'link valid until' : 'expired'}
						{istDate(e.expiresAt)}{e.downloadedAt ? ', downloaded' : ''}
					</li>
				{/each}
			</ul>
		{/if}
	</div>

	<div class="card" aria-labelledby="versions-h">
		<h3 id="versions-h">What you accepted</h3>
		<dl>
			<dt>Terms of Service</dt>
			<dd>v{data.accepted.terms ?? data.current.terms} (current v{data.current.terms})</dd>
			<dt>Privacy Notice</dt>
			<dd>v{data.accepted.privacy ?? data.current.privacy} (current v{data.current.privacy})</dd>
		</dl>
	</div>

	<div class="card" aria-labelledby="consents-h">
		<h3 id="consents-h">Consent records</h3>
		{#if !data.consents.length}
			<p class="muted">No consent records yet.</p>
		{:else}
			<ul class="consents">
				{#each data.consents as c (c.type)}
					<li>
						<div>
							<strong>{LABELS[c.type] ?? c.type}</strong>
							<span class="muted">
								v{c.version} · {c.active ? 'given' : 'withdrawn'}
								<RelativeTime at={c.at} />
							</span>
						</div>
						{#if c.withdrawable}
							<Button size="sm" loading={busy === c.type} onclick={() => withdraw(c.type)}>
								Withdraw
							</Button>
						{:else if c.required && c.active}
							<span class="muted small">Needed for your account</span>
						{/if}
					</li>
				{/each}
			</ul>
			<p class="muted">
				Consents marked "Needed for your account" can only be withdrawn by
				<a href="/settings/delete">deleting your account</a>.
			</p>
		{/if}
	</div>
</section>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		font-size: var(--text-small-heading);
		margin: 0;
	}

	.card {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		min-width: 0;
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.small {
		font-size: var(--text-secondary);
	}

	.list,
	.consents {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.consents li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		min-height: 44px;
	}

	.consents li div {
		display: grid;
		min-width: 0;
	}

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-1) var(--space-3);
		margin: 0;
	}

	dd {
		margin: 0;
	}

	a {
		color: var(--terracotta-text);
	}
</style>
