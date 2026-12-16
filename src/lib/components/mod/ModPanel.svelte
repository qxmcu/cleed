<!--
  One decision on one screen: the content, its reports grouped by reason with counts, the AI
  labels with reasons, and the member's strike history, above a one-tap action bar. Rule,
  track and message are pre-filled from the top report and the AI label, and editable under
  "Edit details". Removals and bans ask once in a confirm sheet; every other action is one tap
  with a 10-second undo (handled by the caller through `act`).
-->
<script lang="ts">
	import {
		Check,
		PauseCircle,
		Trash2,
		MessageSquareWarning,
		Gavel,
		ShieldAlert,
		ExternalLink,
		Lock,
		TriangleAlert
	} from '@lucide/svelte';
	import Button from '../Button.svelte';
	import DmReportPanel from './DmReportPanel.svelte';
	import Dialog from '../Dialog.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import CountdownChip from '../CountdownChip.svelte';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import { FLAIRS } from '#lib/shared/catalog.ts';
	import { SELF_REVIEW_MIN } from '#lib/shared/policy.ts';
	import type { ModRequest } from '#lib/client/moderation.svelte.ts';
	import type { TriageItem, communityItem } from '#lib/server/moderation/triage.ts';

	type CommunityItem = Awaited<ReturnType<typeof communityItem>>;
	type Props = {
		item: TriageItem | CommunityItem;
		/** Runs a decision; the caller handles undo and moving to the next item. */
		act: (request: ModRequest) => void;
		/** Desktop shortcuts: A approve, H hold, R remove, S strike. */
		shortcuts?: boolean;
	};
	let { item, act, shortcuts = false }: Props = $props();

	const SEVERE = [
		['csam', 'Child sexual abuse material'],
		['credible_threat', 'Credible threat of violence'],
		['doxxing', 'Doxxing'],
		['malware', 'Malware'],
		['non_consensual_intimate_images', 'Non-consensual intimate images'],
		['impersonation', 'Impersonation']
	] as const;
	const STRIKE_STEP: Record<string, string> = {
		warn: 'warning',
		mute_24h: '24 h mute',
		suspend_7d: '7-day suspension',
		ban_b: 'ban'
	};
	const STATUS: Record<string, string> = {
		live: 'Live',
		held: 'Held for review',
		removed: 'Removed',
		deleted: 'Deleted',
		active: 'Active',
		cooloff: 'In cool-off',
		banned: 'Banned',
		onboarding: 'Onboarding',
		awaiting_parent: 'Awaiting a parent',
		deleting: 'Deleting'
	};
	const ACTION_NAME: Record<string, string> = {
		approve: 'Approved',
		hold: 'Held',
		remove: 'Removed',
		emergency_hide: 'Emergency hide',
		nudge: 'Warned (no strike)',
		warn: 'Strike: warning',
		mute_24h: 'Strike: 24 h mute',
		suspend_7d: 'Strike: 7-day suspension',
		ban_b: 'Strike: ban',
		ban_a: 'Track A ban',
		ai_label: 'AI label',
		lock: 'Locked',
		fix_flair: 'Flair fixed',
		mark_mature: 'Marked Mature',
		escalate: 'Escalated'
	};

	const content = $derived(
		item.kind === 'content' || item.kind === 'community'
			? item.content
			: item.kind === 'case'
				? item.content
				: null
	);
	const suggestion = $derived(item.kind === 'content' ? item.suggestion : null);
	const member = $derived(item.kind === 'content' || item.kind === 'case' ? item.member : null);
	const isProfile = $derived(content?.type === 'user');
	const isAdminView = $derived(item.kind !== 'community');

	// Editable details, re-filled whenever another item opens.
	let rule = $state('');
	let message = $state('');
	let evidence = $state('');
	let justification = $state('');
	let flair = $state('');
	let removeWithStrike = $state(true);
	let severeRule = $state('');
	let editing = $state(false);
	let showAll = $state(false);
	$effect.pre(() => {
		const s = item.kind === 'content' ? item.suggestion : null;
		rule = s?.rule ?? '';
		message = s?.message ?? 'Reviewed by a moderator.';
		evidence = s?.evidence ?? '';
		justification = '';
		severeRule = s?.track === 'A' ? (s.rule ?? '') : '';
		removeWithStrike = item.kind === 'content' && item.content.type !== 'user';
		editing = false;
		showAll = false;
		flair = '';
	});

	let confirm = $state<null | {
		title: string;
		text: string;
		label: string;
		request: ModRequest;
		severe?: boolean;
	}>(null);
	let confirmOpen = $state(false);
	let confirmError = $state<string | null>(null);

	function base(action: string, extra: Record<string, unknown> = {}) {
		return {
			action,
			target: item.key,
			rule: rule || undefined,
			reason: message.trim() || 'Reviewed by a moderator.',
			evidenceSummary: evidence.trim() || undefined,
			...extra
		};
	}
	const noun = $derived(
		content?.type === 'comment' ? 'Comment' : content?.type === 'user' ? 'Profile' : 'Post'
	);

	function approve() {
		act({
			path: '/admin/actions',
			body: base('approve'),
			label: isProfile ? 'Reports dismissed' : `${noun} approved`,
			undoable: true
		});
	}
	function hold() {
		if (isProfile || content?.status !== 'live') return;
		act({
			path: '/admin/actions',
			body: base('hold'),
			label: `${noun} held for review`,
			undoable: true
		});
	}
	function remove() {
		if (isProfile || !content || content.status === 'removed') return;
		ask({
			title: `Remove this ${noun.toLowerCase()}?`,
			text: `It's hidden from everyone and replaced with a "Removed by mods" stub. The author is told why and can appeal.`,
			label: `Remove ${noun.toLowerCase()}`,
			request: {
				path: '/admin/actions',
				body: base('remove'),
				label: `${noun} removed`,
				undoable: true
			}
		});
	}
	function warn() {
		act({
			path: '/admin/actions',
			body: base('nudge'),
			label: 'Warning sent (no strike)',
			undoable: true
		});
	}
	const next = $derived(member?.nextStrike ?? 'warn');
	function strike() {
		if (!member || member.role === 'admin') return;
		const request: ModRequest = {
			path: '/admin/actions',
			body: base('strike', { remove: removeWithStrike && !isProfile }),
			label: `Strike issued: ${STRIKE_STEP[next]}`,
			undoable: next !== 'ban_b'
		};
		if (next === 'ban_b')
			ask({
				title: 'Ban this account?',
				text: `This is their fourth active strike, so it bans @${member.handle}: they're signed out everywhere and can only appeal.`,
				label: 'Ban account',
				request
			});
		else act(request);
	}
	function trackA() {
		if (!member || member.role === 'admin') return;
		ask({
			title: 'Track A ban',
			text: `${isProfile ? '' : 'The content is removed and '}@${member.handle} is banned now and signed out everywhere. A moderator must confirm within 24 hours or the ban lifts. They can appeal with a linked provider.`,
			label: 'Ban now',
			severe: true,
			request: {
				path: '/admin/actions',
				body: base('ban_a'),
				label: 'Track A ban applied',
				undoable: false
			}
		});
	}
	function ask(c: NonNullable<typeof confirm>) {
		confirm = c;
		confirmError = null;
		confirmOpen = true;
	}
	function confirmed() {
		if (!confirm) return;
		if (confirm.severe) {
			if (!severeRule) {
				confirmError = 'Pick the severe violation.';
				return;
			}
			confirm.request.body.rule = severeRule;
		}
		confirmOpen = false;
		act(confirm.request);
	}
	function other(action: string, label: string, extra: Record<string, unknown> = {}) {
		act({ path: '/admin/actions', body: base(action, extra), label, undoable: true });
	}

	// Appeals and Track A confirmations.
	function resolve(outcome: 'upheld' | 'overturned') {
		if (item.kind !== 'case') return;
		act({
			path: '/admin/appeals/resolve',
			body: {
				decision: item.decision.id,
				outcome,
				reason: message.trim() || 'Reviewed by a moderator.',
				...(item.decision.ownDecision ? { justification: justification.trim() } : {})
			},
			label: outcome === 'upheld' ? 'Appeal upheld' : 'Appeal approved, decision reversed',
			undoable: false
		});
	}
	function confirmBan() {
		if (item.kind !== 'case') return;
		act({
			path: '/admin/confirm/' + item.decision.id,
			body: { reason: message.trim() || 'Confirmed by a moderator.' },
			label: 'Track A ban confirmed',
			undoable: false
		});
	}
	function liftBan() {
		if (item.kind !== 'case') return;
		act({
			path: '/admin/lift/' + item.decision.id,
			body: { reason: message.trim() || 'Not confirmed by a moderator.' },
			label: 'Ban lifted',
			undoable: false
		});
	}

	// Reports on a community, feedback reply, career entry or deleted content: dismiss only.
	function dismissClosed() {
		act({
			path: '/admin/actions',
			body: { action: 'approve', target: item.key, reason: 'Reviewed by a moderator.' },
			label: 'Reports dismissed',
			undoable: true
		});
	}

	// Community mods: actions limited to their community.
	function community(action: string, label: string) {
		if (item.kind !== 'community' || !item.content.community_slug) return;
		act({
			path: `/communities/${item.content.community_slug}/mod/actions`,
			body: { action, target: item.key, reason: message.trim() || 'Community moderator decision.' },
			label,
			undoable: false
		});
	}

	function onkey(e: KeyboardEvent) {
		if (!shortcuts || e.metaKey || e.ctrlKey || e.altKey || confirmOpen) return;
		const el = e.target as HTMLElement;
		if (el.closest('input, textarea, select, [contenteditable], dialog')) return;
		if (item.kind !== 'content') return;
		const key = e.key.toLowerCase();
		const run = { a: approve, h: hold, r: remove, s: strike }[key];
		if (run) {
			e.preventDefault();
			run();
		}
	}
	const long = $derived((content?.body.length ?? 0) > 600);
	const age = (t: number) => {
		const days = Math.floor((Date.now() - t) / 86_400_000);
		return days < 1 ? 'today' : days === 1 ? '1 day' : `${days} days`;
	};
</script>

<svelte:window onkeydown={onkey} />

<article class="panel" aria-label="Decision">
	{#if item.kind === 'dm'}
		<DmReportPanel {item} />
	{:else if item.kind === 'legal'}
		<header class="head">
			<h2>Grievance: {String(item.grievance.type).replaceAll('_', ' ')}</h2>
			{#if typeof item.grievance.deadline === 'number'}<CountdownChip
					until={item.grievance.deadline}
					label="Deadline"
				/>{/if}
		</header>
		<p class="body">{item.grievance.description}</p>
		{#if item.grievance.target_url}<p>
				<a href={String(item.grievance.target_url)}>{item.grievance.target_url}</a>
			</p>{/if}
		<Button href="/admin/grievances#{item.grievance.id}" variant="primary">
			Open in Grievances
		</Button>
	{:else if item.kind === 'closed'}
		<header class="head">
			<h2>Reports on {item.what.toLowerCase()}</h2>
		</header>
		<p class="body">
			{item.what} has no decision of its own here{item.what.startsWith('A deleted')
				? ' because it no longer exists'
				: ''}. Dismissing closes its open reports.
		</p>
		{#if item.url}<p>
				<a href={item.url}>
					Open it <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />
				</a>
			</p>{/if}
		{#if item.reports.length}
			<ul class="reports">
				{#each item.reports as r (r.reason)}
					<li><strong>{r.label}</strong> · {r.count}</li>
				{/each}
			</ul>
		{/if}
		<Button variant="primary" onclick={dismissClosed}>
			{#snippet icon()}<Check size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
			Dismiss reports
		</Button>
	{:else}
		{#if item.kind === 'case'}
			<header class="head">
				<h2>
					{#if item.decision.awaitingConfirmation}Track A ban awaiting confirmation{:else if item.decision.appeal_status === 'open'}Appeal{:else}Decision{/if}
				</h2>
				{#if item.decision.awaitingConfirmation && item.decision.confirm_by}
					<CountdownChip until={item.decision.confirm_by} label="Lifts in" />
				{/if}
			</header>
			<dl class="facts">
				<dt>Decision</dt>
				<dd>
					{ACTION_NAME[item.decision.action] ?? item.decision.action}{#if item.decision.ruleLabel}
						· {item.decision.ruleLabel}{/if}
				</dd>
				<dt>Reason given</dt>
				<dd>{item.decision.reason}</dd>
				<dt>Evidence</dt>
				<dd>{item.decision.evidence_summary}</dd>
				<dt>Made</dt>
				<dd><RelativeTime at={item.decision.created_at} /></dd>
			</dl>
			{#if item.decision.appeal_text}
				<section class="block" aria-label="Appeal">
					<h3>Their appeal</h3>
					<p class="body">{item.decision.appeal_text}</p>
					{#if item.decision.appeal_link}<p>
							<a href={item.decision.appeal_link} rel="noopener nofollow ugc">
								{item.decision.appeal_link}
							</a>
						</p>{/if}
				</section>
			{/if}
		{/if}

		{#if content}
			<section class="block content" aria-label={isProfile ? 'Profile' : 'Content'}>
				<div class="meta">
					<span class="chip">
						{content.type === 'user' ? 'Profile' : content.type === 'comment' ? 'Comment' : 'Post'}
					</span>
					<span class="chip">{STATUS[content.status] ?? content.status}</span>
					{#if content.community_slug}<span class="chip">c/{content.community_slug}</span>{/if}
					<RelativeTime at={content.created_at} />
					<a class="open" href={content.url} target="_blank" rel="noopener">
						Open <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
					</a>
				</div>
				{#if content.title}<h3 class="title">{content.title}</h3>{/if}
				{#if content.body}
					<p class="body" class:clamp={long && !showAll}>{content.body}</p>
					{#if long}<Button variant="ghost" size="sm" onclick={() => (showAll = !showAll)}>
							{showAll ? 'Show less' : 'Show all'}
						</Button>{/if}
				{:else}<p class="muted">No text.</p>{/if}
			</section>
		{:else if item.kind === 'case'}
			<p class="muted">The content was deleted.</p>
		{/if}

		{#if item.kind === 'content' || item.kind === 'community'}
			<div class="cols">
				<section class="block" aria-labelledby="reports-h">
					<h3 id="reports-h">
						Reports {#if item.reports.length}<span class="count">
								{item.reports.reduce((n, r) => n + r.count, 0)}
							</span>{/if}
					</h3>
					{#each item.reports as group (group.reason)}
						<div class="group">
							<span class="chip strong">{group.label} ×{group.count}</span>
							{#each group.notes as note, i (i)}<p class="note">“{note}”</p>{/each}
						</div>
					{:else}<p class="muted">No open reports.</p>{/each}
				</section>
				<section class="block" aria-labelledby="ai-h">
					<h3 id="ai-h">AI labels</h3>
					{#each item.labels as label (label.id)}
						<div class="group">
							<span class="chip strong">
								{label.labels.length
									? label.labels.join(', ').replaceAll('_', ' ')
									: 'Needs human review'}
							</span>
							{#if label.confidence !== null}<span class="muted">
									{Math.round(label.confidence * 100)}% confident
								</span>{/if}
							{#if label.reason}<p class="note">{label.reason}</p>{/if}
						</div>
					{:else}<p class="muted">No AI labels.</p>{/each}
				</section>
			</div>
		{/if}

		{#if member && isAdminView}
			<section class="block" aria-labelledby="member-h">
				<h3 id="member-h">Member</h3>
				<p class="member">
					<a href="/@{member.handle}" target="_blank" rel="noopener">@{member.handle}</a>
					<span class="muted">
						· {STATUS[member.status] ?? member.status} · account {age(member.created_at)} old · {member.karma}
						karma{#if member.age_band === '14-17'}
							· under 18{/if}{#if member.role === 'admin'}
							· admin{/if}
					</span>
				</p>
				<p>
					<strong>
						{member.activeStrikes} active {member.activeStrikes === 1 ? 'strike' : 'strikes'}
					</strong>
					<span class="muted">· next strike: {STRIKE_STEP[member.nextStrike]}</span>
				</p>
				{#if member.decisions.length}
					<ul class="history">
						{#each member.decisions as d (d.id)}
							<li>
								<span>{ACTION_NAME[d.action] ?? d.action}</span>
								<span class="muted">
									<RelativeTime at={d.created_at} />{#if d.appeal_status}
										· appeal {d.appeal_status}{/if}
								</span>
							</li>
						{/each}
					</ul>
				{:else}<p class="muted">No past decisions.</p>{/if}
			</section>
		{/if}

		{#if suggestion?.track === 'A'}
			<p class="warn" role="note">
				<TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" /> The report reason is a Track
				A violation. Check the content before banning.
			</p>
		{/if}

		<section class="details" aria-label="Decision details">
			<button
				type="button"
				class="toggle"
				aria-expanded={editing}
				onclick={() => (editing = !editing)}
			>
				{editing ? 'Hide details' : 'Edit details'}
				<span class="muted">
					· {item.kind === 'content' && rule
						? (REPORT_REASONS.find((r) => r.id === rule)?.label ??
							SEVERE.find(([k]) => k === rule)?.[1] ??
							rule)
						: 'message'}{suggestion?.track ? ` · Track ${suggestion.track}` : ''}
				</span>
			</button>
			{#if editing}
				<div class="fields">
					{#if item.kind === 'content'}
						<label>
							Rule
							<select bind:value={rule}>
								<option value="">No rule</option>
								{#each REPORT_REASONS.filter((r) => r.id !== 'community_rule') as r (r.id)}<option
										value={r.id}
									>
										{r.label}
									</option>{/each}
								{#each SEVERE.filter(([k]) => !REPORT_REASONS.some((r) => r.id === k)) as [k, l] (k)}<option
										value={k}
									>
										{l}
									</option>{/each}
							</select>
						</label>
					{/if}
					<label>
						Message to the member
						<textarea bind:value={message} rows="2" maxlength="1000"></textarea>
					</label>
					{#if item.kind === 'content'}
						<label>
							Evidence summary (shown on their appeal page)
							<textarea bind:value={evidence} rows="2" maxlength="1000"></textarea>
						</label>
						{#if !isProfile}
							<label class="check">
								<input type="checkbox" bind:checked={removeWithStrike} /> Remove the content when striking
							</label>
							{#if content?.type === 'post'}
								<label>
									Flair
									<select bind:value={flair}>
										<option value="">Keep flair</option>
										{#each FLAIRS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
									</select>
								</label>
							{/if}
						{/if}
					{/if}
				</div>
			{/if}
		</section>

		<div class="bar" role="toolbar" aria-label="Actions">
			{#if item.kind === 'content'}
				<Button
					variant={suggestion?.action === 'approve' ? 'primary' : 'secondary'}
					onclick={approve}
				>
					{#snippet icon()}<Check size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
					{isProfile ? 'Dismiss' : 'Approve'}{#if shortcuts}<kbd>A</kbd>{/if}
				</Button>
				{#if !isProfile}
					<Button onclick={hold} disabled={content?.status !== 'live'}>
						{#snippet icon()}<PauseCircle
								size={20}
								strokeWidth={1.5}
								aria-hidden="true"
							/>{/snippet}
						Hold{#if shortcuts}<kbd>H</kbd>{/if}
					</Button>
					<Button
						variant={suggestion?.action === 'remove' ? 'primary' : 'danger'}
						onclick={remove}
						disabled={content?.status === 'removed'}
					>
						{#snippet icon()}<Trash2 size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
						Remove{#if shortcuts}<kbd>R</kbd>{/if}
					</Button>
				{/if}
				<Button onclick={warn} disabled={!member || member.role === 'admin'}>
					{#snippet icon()}<MessageSquareWarning
							size={20}
							strokeWidth={1.5}
							aria-hidden="true"
						/>{/snippet}
					Warn
				</Button>
				<Button onclick={strike} disabled={!member || member.role === 'admin'}>
					{#snippet icon()}<Gavel size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
					Strike: {STRIKE_STEP[next]}{#if shortcuts}<kbd>S</kbd>{/if}
				</Button>
				<Button
					variant={suggestion?.action === 'ban_a' ? 'primary' : 'danger'}
					onclick={trackA}
					disabled={!member || member.role === 'admin'}
				>
					{#snippet icon()}<ShieldAlert size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
					Track A ban
				</Button>
			{:else if item.kind === 'case'}
				{#if item.decision.awaitingConfirmation}
					<Button variant="primary" onclick={confirmBan}>Confirm ban</Button>
					<Button onclick={liftBan}>Lift now</Button>
				{/if}
				{#if item.decision.appeal_status === 'open'}
					{#if item.decision.ownDecision}
						<label class="justify">
							You made this decision. Explain why your review is fair (at least {SELF_REVIEW_MIN}
							characters). The modlog shows it was reviewed by the same moderator.
							<textarea bind:value={justification} rows="3" maxlength="1000"></textarea>
						</label>
					{/if}
					<Button
						variant={item.decision.awaitingConfirmation ? 'secondary' : 'primary'}
						onclick={() => resolve('overturned')}
						disabled={item.decision.ownDecision && justification.trim().length < SELF_REVIEW_MIN}
					>
						Approve appeal
					</Button>
					<Button
						onclick={() => resolve('upheld')}
						disabled={item.decision.ownDecision && justification.trim().length < SELF_REVIEW_MIN}
					>
						Uphold decision
					</Button>
				{/if}
			{:else if item.kind === 'community'}
				{#if item.hidden}
					<Button onclick={() => community('restore', 'Restored to the community')}>Restore</Button>
				{:else}
					<Button
						variant="danger"
						onclick={() => community('remove', 'Removed from the community')}
					>
						Remove from community
					</Button>
				{/if}
				{#if item.reports.length}
					<Button onclick={() => community('dismiss', 'Reports dismissed')}>
						{#snippet icon()}<Check size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
						Dismiss reports
					</Button>
				{/if}
				{#if content?.type === 'post'}
					<Button
						onclick={() =>
							community(
								content?.is_locked ? 'unlock' : 'lock',
								content?.is_locked ? 'Unlocked' : 'Locked'
							)}
					>
						{#snippet icon()}<Lock size={20} strokeWidth={1.5} aria-hidden="true" />{/snippet}
						{content?.is_locked ? 'Unlock' : 'Lock'}
					</Button>
					<Button onclick={() => community('pin', 'Pinned')}>Pin</Button>
				{/if}
				{#if !item.escalated}<Button onclick={() => community('escalate', 'Escalated to Cleed')}>
						Escalate to Cleed
					</Button>{/if}
			{/if}
		</div>
		{#if item.kind === 'content' && !isProfile}
			<div class="more" aria-label="More actions">
				{#if content?.type === 'post'}
					{#if member?.age_band === '18+'}<Button
							size="sm"
							variant="ghost"
							onclick={() => other('mark_mature', 'Marked Mature')}
						>
							Mark Mature
						</Button>{/if}
					{#if flair}<Button
							size="sm"
							variant="ghost"
							onclick={() => other('fix_flair', 'Flair fixed', { flair })}
						>
							Apply flair
						</Button>{/if}
					<Button size="sm" variant="ghost" onclick={() => other('lock', 'Thread locked')}>
						Lock thread
					</Button>
				{/if}
				<Button
					size="sm"
					variant="ghost"
					onclick={() => other('emergency_hide', 'Hidden everywhere')}
				>
					Emergency hide
				</Button>
				<Button size="sm" variant="ghost" onclick={() => other('escalate', 'Escalated to legal')}>
					Escalate
				</Button>
			</div>
		{/if}
	{/if}
</article>

{#if confirm}
	<Dialog
		bind:open={confirmOpen}
		title={confirm.title}
		variant="danger"
		confirmLabel={confirm.label}
		error={confirmError}
		onconfirm={confirmed}
	>
		<p>{confirm.text}</p>
		{#if confirm.severe}
			<label class="field">
				Severe violation
				<select bind:value={severeRule} required>
					<option value="">Pick one</option>
					{#each SEVERE as [k, l] (k)}<option value={k}>{l}</option>{/each}
				</select>
			</label>
		{/if}
		<p class="muted">Message to the member: {message}</p>
	</Dialog>
{/if}

<style>
	.panel {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	h3 {
		margin: 0 0 var(--space-2);
		font-family: var(--font-body);
		font-size: var(--text-secondary);
		font-weight: 600;
		color: var(--muted);
	}

	.block {
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
		min-width: 0;
	}

	.cols {
		display: grid;
		gap: var(--space-3);
	}

	@media (width >= 768px) {
		.cols {
			grid-template-columns: 1fr 1fr;
		}
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.open {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: 32px;
		margin-left: auto;
		color: var(--accent-text);
	}

	.chip {
		display: inline-flex;
		align-items: center;
		min-height: 24px;
		padding: 0 var(--space-2);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--text);
		font-size: var(--text-caption);
	}

	.chip.strong {
		font-weight: 600;
	}

	.count {
		display: inline-grid;
		place-items: center;
		min-width: 20px;
		height: 20px;
		margin-left: var(--space-1);
		padding: 0 var(--space-1);
		border-radius: var(--radius-full);
		background: var(--accent);
		color: var(--on-accent);
		font-size: var(--text-caption);
	}

	.title {
		margin: 0 0 var(--space-2);
		font-family: var(--font-heading);
		font-size: var(--text-small-heading);
		color: var(--text);
	}

	.body {
		margin: 0;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.clamp {
		display: -webkit-box;
		-webkit-line-clamp: 8;
		line-clamp: 8;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.group {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
	}

	.note {
		flex-basis: 100%;
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.member,
	.block p {
		margin: 0 0 var(--space-2);
	}

	.history {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--text-secondary);
	}

	.history li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2);
	}

	.muted {
		color: var(--muted);
	}

	.facts {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--space-1) var(--space-3);
		margin: 0;
	}

	.facts dt {
		color: var(--muted);
	}

	.facts dd {
		margin: 0;
		overflow-wrap: anywhere;
	}

	.warn {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		margin: 0;
		color: var(--muted);
	}

	.toggle {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: none;
		color: var(--text);
		font: inherit;
		align-items: center;
		cursor: pointer;
	}

	.toggle:hover {
		background: var(--hover);
	}

	.toggle:active {
		background: var(--pressed);
	}

	.fields {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-2);
	}

	label,
	.field {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-secondary);
		color: var(--muted);
	}

	.check {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		color: var(--text);
	}

	select,
	.justify {
		display: grid;
		gap: var(--space-2);
		width: 100%;
		color: var(--muted);
	}

	textarea {
		min-height: var(--tap);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
		font-size: var(--text-body);
	}

	.bar {
		position: sticky;
		bottom: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: var(--space-3) 0;
		background: var(--canvas);
	}

	.more {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}

	kbd {
		margin-left: var(--space-2);
		padding: 0 var(--space-1);
		border-radius: var(--radius-input);
		background: var(--fill);
		color: var(--muted);
		font-family: var(--font-code);
		font-size: var(--text-caption);
	}
</style>
