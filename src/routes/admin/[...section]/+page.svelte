<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import { FLAIRS } from '#lib/shared/catalog.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const nav = [
		['', 'Dashboard'],
		['queue', 'Queue'],
		['users', 'Users'],
		['communities', 'Communities'],
		['news-sources', 'News sources'],
		['grievances', 'Grievances and legal'],
		['controls', 'Controls']
	];
	const sections: Record<string, string> = {
		dashboard: 'Dashboard',
		queue: 'Queue',
		item: 'Queue item',
		users: 'Users',
		communities: 'Communities',
		news: 'News sources',
		grievances: 'Grievances and legal',
		controls: 'Controls'
	};
	const queueTypes = ['held', 'report', 'ai', 'appeal', 'confirmation', 'legal'];
	const severe = [
		['csam', 'Child sexual abuse material'],
		['credible_threat', 'Credible threat of violence'],
		['doxxing', 'Doxxing'],
		['malware', 'Malware'],
		['non_consensual_intimate_images', 'Non-consensual intimate images'],
		['impersonation', 'Impersonation']
	];
	const actions = [
		['approve', 'Approve'],
		['fix_flair', 'Fix flair'],
		['mark_mature', 'Mark Mature'],
		['nudge', 'Nudge'],
		['remove', 'Remove'],
		['strike', 'Issue next strike'],
		['lock', 'Lock thread'],
		['ban_a', 'Track A ban'],
		['escalate', 'Escalate']
	];
	const settings = [
		['viral_mode', 'Viral mode'],
		['signup_paused', 'Pause sign-ups'],
		['thresholds', 'AI thresholds'],
		['rubric_prompt', 'New rubric version'],
		['rubric', 'Roll back rubric version'],
		['swear_words', 'Swear words'],
		['slur_words', 'Slur words'],
		['blocked_hosts', 'Blocked hosts'],
		['announcement', 'Announcement'],
		['feature_flags', 'Feature flags']
	];
	const date = (time: number) =>
		new Intl.DateTimeFormat('en', {
			dateStyle: 'medium',
			timeStyle: 'short',
			timeZone: 'UTC'
		}).format(time);
	const itemUrl = (id: string) => '/admin/items/' + encodeURIComponent(id);

	function next(key: string, value: string) {
		const params = new SvelteURLSearchParams(page.url.search);
		params.set(key, value);
		return '?' + params;
	}

	function valueFor(key: string, rows: { key: string; value: string }[]) {
		const row = rows.find((entry) => entry.key === key);
		if (!row) return '';
		const parsed = JSON.parse(row.value) as unknown;
		if (Array.isArray(parsed)) return parsed.join('\n');
		return typeof parsed === 'string' ? parsed : row.value;
	}
</script>

<svelte:head>
	<title>{sections[data.screen]} · Admin · cleed.</title><meta name="robots" content="noindex" />
</svelte:head>

{#snippet reason()}
	<label>Reason <textarea required name="reason" rows="2" maxlength="1000"></textarea></label>
{/snippet}

{#snippet records(rows: Record<string, string | number | null>[])}
	{#if !rows.length}<p class="muted">No records.</p>{/if}
	{#each rows as row (JSON.stringify(row))}
		<dl>
			{#each Object.entries(row) as [key, value] (key)}
				{#if value !== null}<dt>{key.replaceAll('_', ' ')}</dt>
					<dd>{value}</dd>{/if}
			{/each}
		</dl>
	{/each}
{/snippet}

<section class="admin">
	<h1>{sections[data.screen]}</h1>
	<nav aria-label="Admin">
		{#each nav as [path, title] (path)}
			<a href={'/admin' + (path ? '/' + path : '')}>{title}</a>
		{/each}
	</nav>
	{#if form?.message}<p role="status">{form.message}</p>{/if}

	{#if data.screen === 'dashboard'}
		<h2>Usage today</h2>
		<ul class="cards">
			{#each data.data.usage as metric (metric.name)}
				<li>
					<strong>{metric.name}</strong>
					<span>
						{metric.value ??
							(metric.notConfigured ? 'Not configured' : 'Unavailable')}{metric.value !== null &&
						metric.limit
							? ' / ' + metric.limit.toLocaleString()
							: ''}
					</span>
					{#if metric.limit && metric.value !== null}<meter
							class:high={metric.value / metric.limit >= 0.7}
							aria-label={metric.name}
							min="0"
							max={metric.limit}
							high={metric.limit * 0.7}
							value={metric.value}
						></meter>{/if}
				</li>
			{/each}
		</ul>
		<h2>Queue</h2>
		{#if data.data.queue}{@render records([data.data.queue as Record<string, number>])}{/if}
	{:else if data.screen === 'queue'}
		<form method="GET">
			<label>
				Type <select name="type">
					<option value="">All</option>
					{#each queueTypes as type (type)}<option
							value={type}
							selected={page.url.searchParams.get('type') === type}
						>
							{type}
						</option>{/each}
				</select>
			</label>
			<label>
				Age <select name="age">
					<option value="">All</option><option
						value="day"
						selected={page.url.searchParams.get('age') === 'day'}
					>
						Past 24 hours
					</option>
				</select>
			</label>
			<Button type="submit">Apply filters</Button>
		</form>
		{#if !data.data.items.length}<p>The queue is empty.</p>{/if}
		<ul class="cards">
			{#each data.data.items as item (item.kind + item.id)}
				<li class:high={item.deadline !== null && item.deadline < Date.now()}>
					<a href={item.kind === 'legal' ? '/admin/grievances#' + item.id : itemUrl(item.target)}>
						{item.kind} · {item.target}
					</a>
					<time datetime={new Date(item.created_at).toISOString()}>{date(item.created_at)}</time>
					{#if item.deadline && item.deadline < Date.now()}<strong>Overdue</strong>{/if}
				</li>
			{/each}
		</ul>
		{#if data.data.cursor}<a href={next('cursor', data.data.cursor)}>Next page</a>{/if}
	{:else if data.screen === 'item'}
		{@const item = data.data}
		<a href="/admin/queue">Back to queue</a>
		{#if item.kind === 'content'}
			<h2>{item.content.title ?? item.target}</h2>
			<p>{item.content.status}</p>
			<p class="body">{item.content.body}</p>
			<h2>Actions</h2>
			<form method="POST" use:enhance>
				<input type="hidden" name="_csrf" value={page.data.csrfToken} />
				<input type="hidden" name="form" value="moderate" />
				<input type="hidden" name="target" value={item.target} />
				<label>
					Action <select name="action" required>
						{#each actions.filter(([key]) => item.target.startsWith('post:') || !['fix_flair', 'mark_mature', 'lock'].includes(key ?? '')) as [key, title] (key)}
							<option value={key}>{title}</option>
						{/each}
					</select>
				</label>
				<label>
					Rule <select name="rule">
						<option value="">Select a rule</option>
						{#each REPORT_REASONS.filter(({ id }) => !severe.some(([key]) => key === id)) as rule (rule.id)}
							<option value={rule.id}>{rule.label}</option>
						{/each}
						{#each severe as [key, title] (key)}<option value={key}>{title}</option>{/each}
					</select>
				</label>
				<label>
					Flair <select name="flair">
						<option value="">Select a flair</option>
						{#each FLAIRS as flair (flair.id)}<option value={flair.id}>{flair.label}</option>{/each}
					</select>
				</label>
				<label class="check">
					<input type="checkbox" name="remove" /> Remove content with strike
				</label>
				<label>
					Evidence summary <textarea name="evidenceSummary" rows="2" maxlength="1000"></textarea>
				</label>
				{@render reason()}
				<Button type="submit" variant="primary">Apply action</Button>
				<Button type="submit" name="action" value="emergency_hide">Emergency hide</Button>
			</form>
			<h2>AI labels</h2>
			{#each item.labels ?? [] as label (label.id)}
				<p>
					{label.labels.join(', ')} · {label.confidence ?? 'Needs review'} · {label.reason ?? ''}
				</p>
			{:else}<p>No labels.</p>{/each}
			<h2>Reports</h2>
			{@render records(item.reports)}
			<h2>Edit history</h2>
			{@render records(item.revisions)}
			{#if item.author}
				<h2>Author</h2>
				{@render records([item.author.user])}
				<h3>Strikes</h3>
				{@render records(item.author.strikes)}
				<h3>Past actions</h3>
				{@render records(item.author.actions)}
			{/if}
		{:else if item.kind === 'case'}
			{@const details = item.decision as Record<string, string | number | null>}
			{@render records([details])}
			{#if details.confirm_by && !details.confirmed_at && !details.lifted_at}
				<form method="POST" use:enhance>
					<input type="hidden" name="_csrf" value={page.data.csrfToken} />
					<input type="hidden" name="form" value="confirm" />
					<input type="hidden" name="id" value={details.id} />
					{@render reason()}<Button variant="primary" type="submit">Confirm Track A ban</Button>
				</form>
			{/if}
			{#if details.appeal_status === 'open'}
				<form method="POST" use:enhance>
					<input type="hidden" name="_csrf" value={page.data.csrfToken} />
					<input type="hidden" name="form" value="resolve" />
					<input type="hidden" name="decision" value={details.id} />
					<label>
						Outcome <select name="outcome">
							<option value="upheld">Uphold</option><option value="overturned">Overturn</option>
						</select>
					</label>
					{@render reason()}<Button variant="primary" type="submit">Resolve appeal</Button>
				</form>
			{/if}
		{:else}
			<h2>{item.target}</h2>
			{@render records(item.reports)}
		{/if}
	{:else if data.screen === 'users'}
		<form method="GET" action="/admin/users">
			<label>Handle <input name="q" value={data.data.query} /></label>
			<Button type="submit">Search</Button>
		</form>
		<ul class="cards">
			{#each data.data.users as user (user.id)}
				<li>
					<a href={'/admin/users/' + user.id}>{user.handle}</a><span>
						{user.status} · {user.role}
					</span>
				</li>
			{:else}<li>No matching users.</li>{/each}
		</ul>
		{#if data.data.next}<a href={next('after', data.data.next)}>Next page</a>{/if}
		{#if data.data.selected}
			{@const selected = data.data.selected}
			<h2>{selected.user.handle}</h2>
			{@render records([selected.user])}
			<form method="POST" use:enhance>
				<input type="hidden" name="_csrf" value={page.data.csrfToken} />
				<input type="hidden" name="form" value="user" />
				<input type="hidden" name="id" value={selected.user.id} />
				<label>
					Action <select name="operation">
						<option value="grant_builder">Grant Builder</option><option value="revoke_builder">
							Revoke Builder
						</option>
						<option value="grant_admin">Grant admin</option><option value="revoke_admin">
							Revoke admin
						</option>
						<option value="revoke_session">Revoke session</option>
					</select>
				</label>
				<label>
					Session <select name="session">
						<option value="">Select a session</option>
						{#each selected.sessions as session (session.id)}<option value={session.id}>
								{session.device}
							</option>{/each}
					</select>
				</label>
				{@render reason()}<Button type="submit" variant="primary">Apply action</Button>
			</form>
			<h3>Linked providers</h3>
			{@render records(selected.providers)}
			<h3>Strikes</h3>
			{@render records(selected.strikes)}
			<h3>Consent records</h3>
			{@render records(selected.consents)}
		{/if}
	{:else if data.screen === 'communities'}
		{#each data.data.items as community (community.id)}
			<details>
				<summary>{community.name} · {community.member_count} members</summary>
				<form method="POST" use:enhance>
					<input type="hidden" name="_csrf" value={page.data.csrfToken} />
					<input type="hidden" name="form" value="community" />
					<input type="hidden" name="id" value={community.id} />
					<label>
						Action <select name="operation">
							<option value="transfer_ownership">Transfer ownership</option><option value="add_mod">
								Add moderator
							</option>
							<option value="remove_mod">Remove moderator</option><option value="archive">
								Archive
							</option><option value="remove_community">Remove community</option>
						</select>
					</label>
					<label>Handle <input name="handle" /></label>
					{@render reason()}<Button type="submit" variant="primary">Apply action</Button>
				</form>
			</details>
		{:else}<p>No communities.</p>{/each}
		{#if data.data.next}<a href={next('after', data.data.next)}>Next page</a>{/if}
	{:else if data.screen === 'news'}
		{#each [{ id: '', name: '', url: '', tier: 'B', licence: '', topic: '', enabled: 1, last_fetch_status: '' }, ...data.data.items] as source (source.id)}
			<details open={!source.id}>
				<summary>{source.name || 'Add news source'}</summary>
				<form method="POST" use:enhance>
					<input type="hidden" name="_csrf" value={page.data.csrfToken} />
					<input type="hidden" name="form" value="source" /><input
						type="hidden"
						name="id"
						value={source.id}
					/>
					<label>Name <input name="name" value={source.name} required /></label>
					<label>Feed URL <input name="url" type="url" value={source.url} required /></label>
					<label>
						Tier <select name="tier">
							<option value="A" selected={source.tier === 'A'}>A</option><option
								value="B"
								selected={source.tier === 'B'}
							>
								B
							</option>
						</select>
					</label>
					<label>Licence <input name="licence" value={source.licence} required /></label>
					<label>Topic <input name="topic" value={source.topic} required /></label>
					<label class="check">
						<input name="enabled" type="checkbox" checked={source.enabled === 1} /> Enabled
					</label>
					{@render reason()}<Button type="submit" variant="primary">Save source</Button>
					{#if source.id}<Button type="submit" name="operation" value="test_fetch">
							Test fetch
						</Button>{/if}
					{#if source.last_fetch_status}<p>Last fetch · {source.last_fetch_status}</p>{/if}
				</form>
			</details>
		{/each}
		{#if data.data.next}<a href={next('after', data.data.next)}>Next page</a>{/if}
	{:else if data.screen === 'grievances'}
		{#each data.data as item (item.id)}
			<section id={String(item.id)}>
				<h2 class:high={Number(item.deadline) < Date.now() && !item.resolved_at}>{item.type}</h2>
				<p>{item.description}</p>
				<p>{item.target_url}</p>
				<p>Deadline · {date(Number(item.deadline))}</p>
				{#if typeof item.target_url === 'string' && /^(post|comment):[0-9A-Z]{26}$/.test(item.target_url)}
					<form method="POST" use:enhance>
						<input type="hidden" name="_csrf" value={page.data.csrfToken} />
						<input type="hidden" name="form" value="moderate" />
						<input type="hidden" name="target" value={item.target_url} />
						{@render reason()}<Button
							type="submit"
							variant="primary"
							name="action"
							value="emergency_hide"
						>
							Emergency hide
						</Button>
					</form>
				{/if}
				{#if !item.resolved_at}
					<form method="POST" use:enhance>
						<input type="hidden" name="_csrf" value={page.data.csrfToken} />
						<input type="hidden" name="form" value="grievance" /><input
							type="hidden"
							name="id"
							value={item.id}
						/>
						{@render reason()}
						{#if !item.ack_at}<Button type="submit" name="operation" value="acknowledge">
								Acknowledge
							</Button>{/if}
						<Button type="submit" name="operation" value="resolve">Resolve</Button>
					</form>
				{/if}
			</section>
		{:else}<p>No grievances.</p>{/each}
	{:else if data.screen === 'controls'}
		{#each settings as [key, label] (key)}
			<details>
				<summary>{label}</summary>
				<form method="POST" use:enhance>
					<input type="hidden" name="_csrf" value={page.data.csrfToken} />
					<input type="hidden" name="form" value="control" /><input
						type="hidden"
						name="key"
						value={key}
					/>
					{#if key === 'viral_mode' || key === 'signup_paused'}
						<label>
							{label}
							<select name="value">
								<option value="false">Off</option><option
									value="true"
									selected={valueFor(key, data.data.values) === 'true'}
								>
									On
								</option>
							</select>
						</label>
					{:else if key === 'rubric'}
						<label>
							Rubric version <select name="value">
								<option value="">Default rubric</option>
								{#each data.data.rubrics as rubric (rubric.id)}<option
										value={rubric.id}
										selected={valueFor(key, data.data.values) === rubric.id}
									>
										{date(rubric.created_at)} · {rubric.prompt.slice(0, 50)}
									</option>{/each}
							</select>
						</label>
					{:else}
						<label>
							{label}
							<textarea name="value" rows="4" value={valueFor(key ?? '', data.data.values)}
							></textarea>
						</label>
					{/if}
					{@render reason()}<Button type="submit" variant="primary">Save</Button>
				</form>
			</details>
		{/each}
	{/if}
</section>

<style>
	.admin {
		display: grid;
		align-content: start;
		gap: var(--space-4);
		min-width: 0;
		width: 100%;
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	nav a,
	summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		padding-inline: var(--space-2);
	}

	form,
	label,
	details,
	.cards,
	li,
	dl {
		display: grid;
		gap: var(--space-2);
	}

	form {
		padding: var(--space-3);
		background: var(--surface);
		border-radius: var(--radius-card);
	}

	input,
	select,
	textarea {
		max-width: 100%;
		min-height: 44px;
		padding: var(--space-2);
		background: var(--raised);
		color: var(--paper);
		border: 0;
	}

	label.check {
		display: flex;
		align-items: center;
	}

	.cards {
		list-style: none;
		padding: 0;
	}

	li,
	dl,
	dd {
		overflow-wrap: anywhere;
		min-width: 0;
		margin: 0;
	}

	li,
	dl {
		padding: var(--space-2);
		background: var(--surface);
		border-radius: var(--radius-card);
	}

	dt,
	.muted {
		color: var(--muted);
	}

	.body {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.high {
		color: var(--clay-text);
	}
</style>
