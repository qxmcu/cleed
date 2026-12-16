<script lang="ts">
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import AdminNav from '#lib/components/mod/AdminNav.svelte';
	import CountdownChip from '#lib/components/CountdownChip.svelte';

	// A post or comment named by a grievance: "post:ID", or a /p/ID or /b/ID link on Cleed.
	function grievanceTarget(url: unknown): string | null {
		if (typeof url !== 'string') return null;
		if (/^(post|comment):[0-9A-Z]{26}$/.test(url)) return url;
		const m = /\/(?:p|b)\/([0-9A-Z]{26})(?:[/?#]|$)/.exec(url);
		return m ? 'post:' + m[1] : null;
	}
	const ACK_MS = 24 * 3_600_000;
	import type { PageProps } from './$types';
	import { fullTime } from '#lib/shared/format.ts';

	const formatBytes = (n: number) =>
		n >= 1024 ** 3
			? `${(n / 1024 ** 3).toFixed(2)} GB`
			: n >= 1024 ** 2
				? `${(n / 1024 ** 2).toFixed(1)} MB`
				: `${Math.round(n / 1024)} KB`;

	let { data, form }: PageProps = $props();
	const sections: Record<string, string> = {
		dashboard: 'Dashboard',
		users: 'Users',
		communities: 'Communities',
		news: 'News sources',
		grievances: 'Grievances and legal',
		controls: 'Controls'
	};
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
	<AdminNav
		current={data.screen === 'dashboard'
			? ''
			: data.screen === 'news'
				? 'news-sources'
				: data.screen}
	/>
	{#if form?.message}<p role="status">{form.message}</p>{/if}

	{#if data.screen === 'dashboard'}
		<h2>Usage today</h2>
		<ul class="cards figures">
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
		<h2>Image storage</h2>
		{@const st = data.data.storage}
		<ul class="cards figures">
			<li>
				<strong>Uploads</strong>
				<span>
					{!st.uploads
						? 'Off'
						: st.paused === 'full'
							? 'Paused: storage is near the free tier'
							: st.paused === 'provider'
								? 'Paused until 00:00 UTC: Backblaze refused requests today'
								: 'On'} · {st.kind === 'b2'
						? 'Backblaze B2'
						: st.kind === 'r2'
							? 'R2'
							: 'No storage set'}
				</span>
			</li>
			<li>
				<strong>Bucket size</strong>
				<span>
					{formatBytes(st.bytes)} in {st.objects.toLocaleString()} files · uploads pause at {formatBytes(
						st.pauseAt
					)}
				</span>
				<meter
					class:high={st.bytes / st.pauseAt >= 0.7}
					aria-label="Bucket size"
					min="0"
					max={st.pauseAt}
					high={st.pauseAt * 0.7}
					value={st.bytes}
				></meter>
			</li>
			<li>
				<strong>Backblaze calls today (UTC)</strong>
				<span>
					{st.callsToday.toLocaleString()} calls, {st.readsToday.toLocaleString()} downloads / {st.budget.toLocaleString()}{st.errorsToday
						? ` · ${st.errorsToday} errors`
						: ''}
				</span>
				<meter
					class:high={st.readsToday / st.budget >= 0.7}
					aria-label="Backblaze downloads today"
					min="0"
					max={st.budget}
					high={st.budget * 0.7}
					value={st.readsToday}
				></meter>
			</li>
		</ul>
		<h2>Scheduled jobs</h2>
		<ul class="cards">
			{#each data.data.jobs as job (job.name)}
				<li>
					<strong>{job.name}</strong>
					<span>
						{job.ok ? 'OK' : `Failed (${job.status})`}{job.late ? ' · Late' : ''} · {fullTime(
							job.last_run
						)} · {job.source} · {job.ms} ms
					</span>
					{#if job.summary}<code class="summary">{job.summary}</code>{/if}
				</li>
			{:else}<li>No job has run yet.</li>{/each}
		</ul>
		<h2>Queue</h2>
		{#if Number((data.data.queue as Record<string, number> | null)?.appeals_overdue ?? 0) > 0}
			<p class="overdue" role="status">
				{(data.data.queue as Record<string, number>).appeals_overdue} appeal(s) open for more than 7 days.
				<a href="/admin/queue">Review them in the queue</a>.
			</p>
		{/if}
		{#if data.data.queue}{@render records([data.data.queue as Record<string, number>])}{/if}
		<h2>AI labels to review</h2>
		<ul class="cards">
			{#each data.data.aiLabels as item (item.url)}
				<li><a href={item.url}>{item.title}</a><span>{item.marks} marks</span></li>
			{:else}<li>No AI labels waiting for review.</li>{/each}
		</ul>
	{:else if data.screen === 'users'}
		<form class="search" method="GET" action="/admin/users">
			<label>Handle <input name="q" value={data.data.query} /></label>
			<Button type="submit">Search</Button>
		</form>
		<ul class="rows">
			{#each data.data.users as user (user.id)}
				<li>
					<a href={'/admin/users/' + user.id}>{user.handle}</a><span class="muted">
						{user.status} · {user.role}{user.is_founder ? ' · founder' : ''}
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
				<p>Received · {date(Number(item.received_at))}</p>
				{#if !item.resolved_at}
					<p class="timers">
						{#if !item.ack_at}
							<CountdownChip until={Number(item.received_at) + ACK_MS} label="Acknowledge in" />
						{/if}
						<CountdownChip until={Number(item.deadline)} label="Deadline in" />
					</p>
				{:else}
					<p>Resolved · {date(Number(item.resolved_at))}</p>
				{/if}
				{#if grievanceTarget(item.target_url) && !item.resolved_at}
					<form method="POST" use:enhance>
						<input type="hidden" name="_csrf" value={page.data.csrfToken} />
						<input type="hidden" name="form" value="moderate" />
						<input type="hidden" name="target" value={grievanceTarget(item.target_url)} />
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

	summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: var(--tap);
		font-weight: 500;
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary::after {
		color: var(--muted);
		content: '+';
	}

	details[open] > summary::after {
		content: '−';
	}

	summary:hover {
		color: var(--text);
	}

	details {
		border-bottom: 1px solid var(--rule);
	}

	details[open] {
		padding-bottom: var(--space-4);
	}

	h2 {
		margin: var(--space-4) 0 0;
		font-size: var(--text-small-heading);
	}

	form,
	label,
	details,
	.cards,
	li {
		display: grid;
		gap: var(--space-2);
	}

	dl {
		display: grid;
		grid-template-columns: minmax(0, max-content) minmax(0, 1fr);
		gap: var(--space-1) var(--space-5);
		font-size: var(--text-secondary);
	}

	dt::first-letter {
		text-transform: uppercase;
	}

	.figures {
		grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
	}

	.figures li {
		align-content: start;
		gap: var(--space-1);
	}

	.figures strong {
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 500;
	}

	.figures span {
		font-size: var(--text-body);
		font-variant-numeric: tabular-nums;
	}

	meter {
		width: 100%;
		height: 4px;
		margin-top: var(--space-1);
		border: 0;
		border-radius: 0;
		background: var(--raised);
		appearance: none;
	}

	meter::-webkit-meter-bar {
		height: 4px;
		border: 0;
		border-radius: 0;
		background: var(--raised);
	}

	meter::-webkit-meter-optimum-value {
		background: var(--muted);
	}

	meter::-webkit-meter-suboptimum-value,
	meter::-webkit-meter-even-less-good-value {
		background: var(--accent);
	}

	meter::-moz-meter-bar {
		background: var(--muted);
	}

	form {
		padding: var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	input,
	select,
	textarea {
		max-width: 100%;
		min-height: 44px;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
	}

	label.check {
		display: flex;
		align-items: center;
	}

	.cards,
	.rows {
		list-style: none;
		padding: 0;
	}

	form.search {
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		padding: 0;
		border: 0;
	}

	.rows {
		margin: 0;
		border-top: 1px solid var(--rule);
	}

	.rows > li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-1) var(--space-4);
		padding: var(--space-3) 0;
		border: 0;
		border-bottom: 1px solid var(--rule);
		border-radius: 0;
	}

	.overdue {
		color: var(--accent-text);
		font-weight: 600;
	}

	.summary {
		font-family: var(--font-code);
		font-size: var(--text-caption);
		color: var(--muted);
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
		padding: var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	dt,
	.muted {
		color: var(--muted);
	}

	.high {
		color: var(--danger-text);
	}

	.timers {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
</style>
