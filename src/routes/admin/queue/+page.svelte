<!--
  Admin › Queue, built for speed: the list on the left (phones: above), the selected item's
  whole decision on the right. Acting opens the next item straight away. Bulk select handles
  spam waves; desktop shortcuts: A approve, H hold, R remove, S strike, J/K next/previous,
  X select.
-->
<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { ArrowLeft } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import CountdownChip from '#lib/components/CountdownChip.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import AdminNav from '#lib/components/mod/AdminNav.svelte';
	import ModPanel from '#lib/components/mod/ModPanel.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { runDecision, type ModRequest } from '#lib/client/moderation.svelte.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { TriageItem } from '#lib/server/moderation/triage.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const FILTERS = [
		['all', 'All'],
		['reports', 'Reports'],
		['ai', 'AI flagged'],
		['held', 'Held'],
		['appeals', 'Appeals'],
		['confirmation', 'Track A awaiting'],
		['legal', 'Legal']
	] as const;
	const KIND: Record<string, string> = {
		reports: 'Reports',
		ai: 'AI',
		held: 'Held',
		appeals: 'Appeal',
		confirmation: 'Track A',
		legal: 'Legal'
	};
	const reasonLabel = (id: string) =>
		REPORT_REASONS.find((r) => r.id === id.split(':')[0])?.label ?? id.replaceAll('_', ' ');

	type Row = (typeof data.queue.items)[number];
	let items = $state<Row[]>([]);
	let cursor = $state<string | null>(null);
	let selectedKey = $state<string | null>(null);
	let item = $state<TriageItem | null>(null);
	let itemError = $state<string | null>(null);
	let loadingItem = $state(false);
	let showPanelOnPhone = $state(false);
	let selected = $state<string[]>([]);
	$effect.pre(() => {
		items = data.queue.items;
		cursor = data.queue.cursor;
		item = data.item;
		selectedKey = data.item?.key ?? null;
		showPanelOnPhone = page.url.searchParams.has('item');
		selected = [];
	});

	const index = $derived(items.findIndex((i) => i.key === selectedKey));
	const filter = $derived(data.queue.filter);

	async function open(key: string, phone = true) {
		selectedKey = key;
		showPanelOnPhone = phone;
		itemError = null;
		loadingItem = true;
		const res = await api<TriageItem>('/admin/triage/item?key=' + encodeURIComponent(key));
		if (selectedKey !== key) return;
		loadingItem = false;
		if (res.ok) item = res.data;
		else {
			item = null;
			itemError = res.status === 404 ? 'This item was handled or deleted.' : res.message;
		}
	}

	/** After a decision: drop the item and open the next one (or the one before, at the end). */
	function advance(key: string) {
		const at = items.findIndex((i) => i.key === key);
		const removed = items[at];
		items = items.filter((i) => i.key !== key);
		const next = items[at] ?? items[at - 1];
		if (next) void open(next.key, showPanelOnPhone);
		else {
			item = null;
			selectedKey = null;
			showPanelOnPhone = false;
			if (cursor) void loadMore();
		}
		return removed;
	}

	function act(request: ModRequest) {
		const key = String(request.body.target ?? item?.key ?? selectedKey);
		handled.add(key);
		const removed = advance(key);
		runDecision(request, {
			onundo: () => {
				handled.delete(key);
				if (removed && !items.some((i) => i.key === removed.key)) {
					items = [removed, ...items];
					void open(removed.key, showPanelOnPhone);
				}
			},
			onfail: () => void invalidateAll()
		});
	}

	// Keys decided in this visit (bookkeeping, not UI state).
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const handled = new Set<string>();

	async function loadMore() {
		if (!cursor) return;
		const res = await api<typeof data.queue>(
			`/admin/triage?filter=${filter}&cursor=${encodeURIComponent(cursor)}`
		);
		if (!res.ok) return void toast('error', res.message);
		// Each source pages on its own, so a later page can repeat an item already shown or
		// already decided in this visit; both are dropped (6·L8).
		const known = new Set(items.map((i) => i.key));
		items = [...items, ...res.data.items.filter((i) => !known.has(i.key) && !handled.has(i.key))];
		cursor = res.data.cursor;
		if (!selectedKey && items[0]) void open(items[0].key, false);
	}

	// Bulk: content items only (posts and comments), up to 10 a request.
	const bulkable = (key: string) => key.startsWith('post:') || key.startsWith('comment:');
	function toggle(key: string) {
		selected = selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key];
	}
	let bulkRule = $state('spam');
	let bulkConfirm = $state(false);
	let bulkBusy = $state(false);
	async function bulk(action: 'approve' | 'hold' | 'remove') {
		bulkBusy = true;
		const targets = [...selected];
		let done = 0;
		const failed: string[] = [];
		for (let i = 0; i < targets.length; i += 10) {
			const chunk = targets.slice(i, i + 10);
			const res = await api<{ results: { target: string; ok: boolean }[] }>('/admin/actions/bulk', {
				body: {
					targets: chunk,
					action,
					rule: action === 'approve' ? undefined : bulkRule,
					reason:
						action === 'approve'
							? 'Reviewed by a moderator.'
							: `Breaks the rule: ${reasonLabel(bulkRule)}.`
				}
			});
			if (!res.ok) {
				failed.push(...chunk);
				continue;
			}
			for (const r of res.data.results) {
				if (r.ok) done++;
				else failed.push(r.target);
			}
		}
		bulkBusy = false;
		bulkConfirm = false;
		toast(
			failed.length ? 'error' : 'success',
			failed.length
				? `${done} done, ${failed.length} changed meanwhile. Check them one by one.`
				: `${done} ${done === 1 ? 'item' : 'items'} ${action === 'approve' ? 'approved' : action === 'hold' ? 'held' : 'removed'}`
		);
		selected = [];
		await invalidateAll();
	}

	function onkey(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const el = e.target as HTMLElement;
		if (el.closest('input, textarea, select, [contenteditable], dialog')) return;
		const key = e.key.toLowerCase();
		if (key === 'j' || key === 'k') {
			const to = items[index + (key === 'j' ? 1 : -1)];
			if (to) {
				e.preventDefault();
				void open(to.key, showPanelOnPhone);
				document.getElementById('row-' + cssId(to.key))?.scrollIntoView({ block: 'nearest' });
			}
		} else if (key === 'x' && selectedKey && bulkable(selectedKey)) {
			e.preventDefault();
			toggle(selectedKey);
		}
	}
	const cssId = (key: string) => key.replace(/[^a-zA-Z0-9]/g, '-');
	const desktop = $derived(
		typeof window !== 'undefined' && window.matchMedia('(width >= 1024px)').matches
	);
</script>

<svelte:head>
	<title>Queue · Admin · cleed.</title><meta name="robots" content="noindex" />
</svelte:head>
<svelte:window onkeydown={onkey} />

<section class="queue" class:panel-open={showPanelOnPhone}>
	<header class="top">
		<h1>Queue</h1>
		<AdminNav current="queue" />
		<nav class="filters" aria-label="Queue filters">
			{#each FILTERS as [id, label] (id)}
				<a
					href={id === 'all' ? '/admin/queue' : '/admin/queue?filter=' + id}
					class="filter"
					aria-current={filter === id ? 'page' : undefined}
				>
					{label}
				</a>
			{/each}
		</nav>
	</header>

	<div class="layout">
		<div class="list-col">
			{#if selected.length}
				<div class="bulk" role="region" aria-label="Bulk actions">
					<strong>{selected.length} selected</strong>
					<label class="rule">
						<span class="visually-hidden">Rule for held or removed items</span>
						<select bind:value={bulkRule}>
							{#each REPORT_REASONS.filter((r) => r.id !== 'community_rule') as r (r.id)}<option
									value={r.id}
								>
									{r.label}
								</option>{/each}
						</select>
					</label>
					<Button size="sm" onclick={() => bulk('approve')} loading={bulkBusy}>Approve</Button>
					<Button size="sm" onclick={() => bulk('hold')} loading={bulkBusy}>Hold</Button>
					<Button
						size="sm"
						variant="danger"
						onclick={() => (bulkConfirm = true)}
						disabled={bulkBusy}
					>
						Remove
					</Button>
					<Button size="sm" variant="ghost" onclick={() => (selected = [])}>Clear</Button>
				</div>
			{/if}
			{#if !items.length}
				<EmptyState
					illustration="empty-feed"
					title="The queue is clear"
					text={filter === 'all'
						? 'Nothing needs a human right now.'
						: 'Nothing in this filter. Try All.'}
				/>
			{:else}
				<ul class="list" aria-label="Items to review">
					{#each items as row (row.key)}
						<li
							id="row-{cssId(row.key)}"
							class:current={row.key === selectedKey}
							class:high={row.priority > 0}
						>
							{#if bulkable(row.key)}
								<input
									type="checkbox"
									aria-label="Select {row.preview ?? row.key}"
									checked={selected.includes(row.key)}
									onchange={() => toggle(row.key)}
								/>
							{:else}<span class="spacer"></span>{/if}
							<button
								type="button"
								class="row"
								aria-current={row.key === selectedKey ? 'true' : undefined}
								onclick={() => open(row.key)}
							>
								<span class="tags">
									{#if row.priority > 0}<span class="tag urgent">High priority</span>{/if}
									{#each row.kinds as k (k)}<span class="tag">
											{KIND[k] ?? k}{#if k === 'reports'}
												{row.reports}{/if}
										</span>{/each}
								</span>
								<span class="text">{row.preview ?? row.key}</span>
								<span class="sub">
									{#if row.reasons.length}{row.reasons.slice(0, 2).map(reasonLabel).join(', ')} ·
									{/if}<RelativeTime at={row.created_at} />
								</span>
								{#if row.deadline && row.kinds.includes('confirmation')}
									<CountdownChip until={row.deadline} label="Lifts in" doneLabel="Lifted" />
								{/if}
							</button>
						</li>
					{/each}
				</ul>
				{#if cursor}<Button onclick={loadMore} full>Load more</Button>{/if}
			{/if}
		</div>

		<div class="panel-col">
			<button type="button" class="back" onclick={() => (showPanelOnPhone = false)}>
				<ArrowLeft size={20} strokeWidth={1.5} aria-hidden="true" /> Back to the list
			</button>
			{#if loadingItem && !item}
				<Skeleton variant="card" label="Loading the item" />
			{:else if itemError}
				<p role="alert">{itemError}</p>
				<Button onclick={() => goto('/admin/queue', { invalidateAll: true })}>
					Reload the queue
				</Button>
			{:else if item}
				<div class:dim={loadingItem}>
					<ModPanel {item} {act} shortcuts={desktop} />
				</div>
			{:else if items.length}
				<p class="muted">Pick an item to review.</p>
			{/if}
			{#if desktop}<p class="keys muted">
					Shortcuts: A approve · H hold · R remove · S strike · J/K next/previous · X select
				</p>{/if}
		</div>
	</div>
</section>

<Dialog
	bind:open={bulkConfirm}
	title="Remove {selected.length} {selected.length === 1 ? 'item' : 'items'}?"
	variant="danger"
	confirmLabel="Remove {selected.length}"
	submitting={bulkBusy}
	onconfirm={() => bulk('remove')}
>
	<p>
		Each is hidden and replaced with a "Removed by mods" stub. Each author is told the rule ({reasonLabel(
			bulkRule
		)}) and can appeal.
	</p>
</Dialog>

<style>
	.queue {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--text-section);
	}

	.top {
		display: grid;
		gap: var(--space-3);
	}

	.filters {
		display: flex;
		gap: var(--space-2);
		overflow-x: auto;
		padding-bottom: var(--space-1);
	}

	.filter {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-4);
		border-radius: var(--radius-full);
		background: var(--fill);
		color: var(--paper);
		text-decoration: none;
		white-space: nowrap;
	}

	.filter:hover {
		background: var(--hover);
	}

	.filter:active {
		background: var(--pressed);
	}

	.filter[aria-current='page'] {
		background: var(--selected);
		font-weight: 600;
	}

	.layout {
		display: grid;
		gap: var(--space-5);
		min-width: 0;
	}

	.list {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.list li {
		display: grid;
		grid-template-columns: var(--tap) 1fr;
		align-items: start;
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.list li.current {
		background: var(--selected);
	}

	.list input,
	.spacer {
		justify-self: center;
		width: 20px;
		height: 20px;
		margin-top: var(--space-4);
		accent-color: var(--terracotta);
	}

	.row {
		display: grid;
		gap: var(--space-1);
		min-height: var(--tap);
		padding: var(--space-3) var(--space-3) var(--space-3) 0;
		border: 0;
		border-radius: var(--radius-card);
		background: none;
		color: var(--paper);
		font: inherit;
		text-align: left;
		cursor: pointer;
		min-width: 0;
	}

	.row:hover {
		background: var(--hover);
	}

	.row:active {
		background: var(--pressed);
	}

	.tags {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}

	.tag {
		padding: 0 var(--space-2);
		border-radius: var(--radius-full);
		background: var(--fill);
		font-size: var(--text-caption);
	}

	.tag.urgent {
		background: var(--terracotta);
		color: var(--on-terracotta);
	}

	.text {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sub,
	.muted {
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.bulk {
		position: sticky;
		top: calc(var(--topbar-height) + var(--space-2));
		z-index: var(--z-sticky);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	.rule select {
		min-height: 36px;
		border: 0;
		border-radius: var(--radius-input);
		background: var(--fill-input);
		color: var(--paper);
		font: inherit;
	}

	.back {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		margin-bottom: var(--space-2);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		cursor: pointer;
	}

	.dim {
		opacity: 0.6;
	}

	.keys {
		margin-top: var(--space-3);
	}

	/* Phones and tablets: the list, then one item at a time with a Back button. */
	@media (width < 1024px) {
		.panel-col {
			display: none;
		}

		.panel-open .panel-col {
			display: block;
		}

		.panel-open .list-col,
		.panel-open .top {
			display: none;
		}
	}

	@media (width >= 1024px) {
		.layout {
			grid-template-columns: minmax(280px, 340px) minmax(0, 1fr);
			align-items: start;
		}

		.list-col {
			position: sticky;
			top: calc(var(--topbar-height) + var(--space-4));
			max-height: calc(100dvh - var(--topbar-height) - var(--space-6));
			overflow-y: auto;
		}

		.back {
			display: none;
		}
	}
</style>
