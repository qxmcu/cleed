<!--
  A reported conversation in the moderation queue. Nothing from the messages shows until the
  moderator chooses "Open reported messages", and that is logged in the modlog (without text).
  Only the copies taken by the reports are shown: the reported messages and up to 10 before each.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { Lock, ShieldAlert } from '@lucide/svelte';
	import Button from '../Button.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '../toast.svelte.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { dmReportSummary } from '#lib/server/moderation/dm.ts';

	type Item = Awaited<ReturnType<typeof dmReportSummary>>;
	let { item }: { item: Item } = $props();

	type Evidence = {
		id: string;
		senderId: string | null;
		kind: string;
		text: string | null;
		reported: boolean;
		createdAt: number;
	};
	let evidence = $state<Evidence[] | null>(null);
	let opening = $state(false);
	let deciding = $state(false);

	const label = (id: string) =>
		REPORT_REASONS.find((r) => r.id === id)?.label ?? id.replaceAll('_', ' ');
	const nameOf = (id: string | null) =>
		item.people.find((p) => p.id === id)?.name ?? 'Deleted account';

	async function open() {
		opening = true;
		const res = await api<{ messages: Evidence[] }>(`/admin/dm/${item.conversationId}/evidence`, {
			method: 'POST'
		});
		opening = false;
		if (!res.ok) return toast('error', res.message);
		evidence = res.data.messages;
	}

	async function decide(action: 'dismiss' | 'remove') {
		deciding = true;
		const res = await api(`/admin/dm/${item.conversationId}/decision`, { body: { action } });
		deciding = false;
		if (!res.ok) return toast('error', res.message);
		toast('success', action === 'remove' ? 'Reported messages removed' : 'Reports dismissed');
		await goto('/admin/queue', { invalidateAll: true });
	}
</script>

<header class="head">
	<h2>Reported direct messages</h2>
	{#if item.teen !== 'none'}<span class="tag">
			<ShieldAlert size={14} strokeWidth={1.5} aria-hidden="true" /> Includes a member under 18
		</span>{/if}
	{#if item.trusted}<span class="tag">Trusted colleague chat</span>{/if}
</header>

<section aria-labelledby="dm-reports-h">
	<h3 id="dm-reports-h">Reports</h3>
	<ul class="plain">
		{#each item.reports as r (r.id)}
			<li>
				<strong>{label(r.reason)}</strong>
				{#if r.priority}<span class="tag">High priority</span>{/if}
				<span class="muted">
					· {r.byAi ? 'AI safety check' : 'Member report'} · <RelativeTime at={r.createdAt} /> · {r.status}
				</span>
				{#if r.note}<p class="note">{r.note}</p>{/if}
			</li>
		{/each}
	</ul>
</section>

<section aria-labelledby="dm-people-h">
	<h3 id="dm-people-h">People</h3>
	<ul class="plain">
		{#each item.people as p (p.id)}
			<li>
				<a href="/@{p.handle}">{p.name}</a>
				<span class="muted">@{p.handle}{p.teen ? ' · under 18' : ''} · {p.status}</span>
				<a href="/admin/queue?item={encodeURIComponent(`user:${p.id}`)}">Strikes and bans</a>
			</li>
		{/each}
	</ul>
</section>

<section aria-labelledby="dm-evidence-h">
	<h3 id="dm-evidence-h">Reported messages</h3>
	{#if evidence === null}
		<p class="muted">
			<Lock size={14} strokeWidth={1.5} aria-hidden="true" />
			{item.evidenceCount} message copies are kept with these reports. Opening them is logged in the modlog.
		</p>
		<div><Button loading={opening} onclick={open}>Open reported messages</Button></div>
	{:else if !evidence.length}
		<p class="muted">No copies were kept.</p>
	{:else}
		<ol class="evidence">
			{#each evidence as m (m.id)}
				<li class:reported={m.reported}>
					<span class="muted">
						{m.kind === 'system' ? 'Safety notice' : nameOf(m.senderId)} · <RelativeTime
							at={m.createdAt}
						/>{m.reported ? ' · reported' : ''}
					</span>
					<p>{m.kind === 'image' ? 'Photo' : (m.text ?? '(no text)')}</p>
				</li>
			{/each}
		</ol>
	{/if}
</section>

<div class="actions">
	<Button variant="danger" loading={deciding} onclick={() => decide('remove')}>
		Remove reported messages
	</Button>
	<Button loading={deciding} onclick={() => decide('dismiss')}>Dismiss reports</Button>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	h2 {
		margin: 0;
		font-size: var(--text-section);
		font-family: var(--font-heading);
	}

	h3 {
		margin: var(--space-3) 0 var(--space-2);
		font-size: var(--text-small-heading);
	}

	.tag {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px var(--space-2);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		font-size: var(--text-caption);
	}

	.plain {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.muted {
		color: var(--muted);
	}

	.note {
		margin: 4px 0 0;
	}

	.evidence {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.evidence li {
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
	}

	.evidence li.reported {
		background: var(--selected);
	}

	.evidence p {
		margin: 4px 0 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-4);
	}
</style>
