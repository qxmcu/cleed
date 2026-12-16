<script lang="ts">
	import { page } from '$app/state';
	import { enhance } from '$app/forms';
	import Button from '#lib/components/Button.svelte';
	import { FLAIRS } from '#lib/shared/catalog.ts';
	import {
		BANNER_COLORS,
		BANNER_MOTIFS,
		FLAIR_COLORS,
		POST_FLAIRS_MIN,
		parseBanner
	} from '#lib/shared/communities.ts';
	import CommunityFlairChip from '#lib/components/community/CommunityFlairChip.svelte';
	import { istDate } from '#lib/shared/format.ts';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const tabs = ['Queue', 'Rules', 'Flairs', 'Mods', 'Bans', 'Settings', 'Modlog'];
	const current = $derived(
		tabs.find((tab) => tab.toLowerCase() === page.url.searchParams.get('tab')) ?? 'Queue'
	);
	const banner = $derived(parseBanner(data.scope.banner));
	const allowedFlairs = $derived.by((): string[] => {
		try {
			const list: unknown = JSON.parse(data.scope.allowed_flairs ?? '[]');
			return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
		} catch {
			return [];
		}
	});
	const date = istDate;

	// Private communities: invite links for mods, visibility for the owner.
	let invite = $state<string | null>(null);
	async function makeInvite() {
		const res = await api<{ url: string }>(`/communities/${data.scope.slug}/invites`, {
			body: {}
		});
		if (!res.ok) return void toast('error', res.message);
		invite = new URL(res.data.url, location.origin).toString();
		await navigator.clipboard?.writeText(invite).catch(() => undefined);
		toast('success', 'Invite link copied. It works for 7 days or 100 joins.');
	}
	async function revoke() {
		const res = await api(`/communities/${data.scope.slug}/invites`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		invite = null;
		toast('success', 'All invite links stopped working');
	}
	async function setVisibility(visibility: 'public' | 'private') {
		const res = await api(`/communities/${data.scope.slug}/visibility`, {
			method: 'PUT',
			body: { visibility }
		});
		if (!res.ok) return void toast('error', res.message);
		toast(
			'success',
			visibility === 'private' ? 'Community is now private' : 'Community is now public'
		);
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>{data.scope.name} · Community moderation · cleed.</title><meta
		name="robots"
		content="noindex"
	/>
</svelte:head>

{#snippet flairForms(kind: 'post' | 'user', list: { id: string; name: string; color: string }[])}
	{#each [...list, { id: '', name: '', color: 'neutral' }] as flair, i (flair.id || 'new-' + kind)}
		<form method="POST" use:enhance>
			<input type="hidden" name="id" value={flair.id} />
			<input type="hidden" name="kind" value={kind} />
			{#if flair.id}<CommunityFlairChip
					flair={{
						id: flair.id,
						name: flair.name,
						color: flair.color as (typeof FLAIR_COLORS)[number]
					}}
				/>{/if}
			<label>
				{flair.id ? 'Name' : kind === 'post' ? 'New post flair' : 'New user flair'}
				<input name="name" required maxlength="32" value={flair.name} />
			</label>
			<label>
				Colour
				<select name="color" value={flair.color}>
					{#each FLAIR_COLORS as color (color)}<option value={color}>{color}</option>{/each}
				</select>
			</label>
			<input type="hidden" name="position" value={flair.id ? i + 1 : list.length + 1} />
			{@render reason()}
			<Button type="submit" variant="primary" name="action" value="save_flair">
				{flair.id ? 'Save flair' : 'Add flair'}
			</Button>
			{#if flair.id && (kind === 'user' || list.length > POST_FLAIRS_MIN)}<Button
					type="submit"
					name="action"
					value="delete_flair"
				>
					Delete flair
				</Button>{/if}
		</form>
	{/each}
{/snippet}

{#snippet reason()}
	<input type="hidden" name="_csrf" value={page.data.csrfToken} />
	<label>Reason <textarea required name="reason" rows="2" maxlength="1000"></textarea></label>
{/snippet}

<section class="content">
	<h1>{data.scope.name} moderation</h1>
	<nav aria-label="Community moderation">
		{#each tabs as tab (tab)}
			<a href={'?tab=' + tab.toLowerCase()} aria-current={tab === current ? 'page' : undefined}>
				{tab}
			</a>
		{/each}
	</nav>
	{#if form?.message}<p role="status">{form.message}</p>{/if}
	{#if current === 'Queue'}
		<h2>Reports</h2>
		{#each data.queue.reports as report (report.id)}
			<details>
				<summary>{report.reason} · {report.target}</summary>
				{#if report.note}<p>{report.note}</p>{/if}
				{#if report.escalated_at}<p>Escalated to Cleed</p>{:else}
					<form method="POST" use:enhance>
						<input type="hidden" name="target" value={report.target} />
						{@render reason()}<Button type="submit" name="action" value="escalate">
							Escalate to Cleed
						</Button>
					</form>
				{/if}
			</details>
		{:else}<p>No open reports.</p>{/each}
		<h2>Community posts</h2>
		{#each data.queue.posts as post (post.id)}
			<details>
				<summary>{post.title ?? post.id}</summary>
				<p>{post.body}</p>
				{#each data.queue.flags.filter(({ target }) => target === 'post:' + post.id) as flag, i (i)}
					<p>{flag.reason ?? flag.labels}</p>
				{/each}
				<form method="POST" use:enhance>
					<input type="hidden" name="target" value={'post:' + post.id} />
					<label>
						Action <select name="action">
							<option value="remove">Remove from community</option>
							<option value={post.community_pinned ? 'unpin' : 'pin'}>
								{post.community_pinned ? 'Unpin' : 'Pin'}
							</option>
							<option value={post.is_locked ? 'unlock' : 'lock'}>
								{post.is_locked ? 'Unlock' : 'Lock'}
							</option>
							<option value="escalate">Escalate to Cleed</option>
						</select>
					</label>
					{@render reason()}<Button type="submit" variant="primary">Apply action</Button>
				</form>
			</details>
		{:else}<p>No community posts.</p>{/each}
		{#if data.queue.next}<a href={'?after=' + data.queue.next}>Next page</a>{/if}
	{:else if current === 'Rules'}
		{#each [...data.rules, { id: '', title: '', text: '', position: Math.min(data.rules.length + 1, 10) }] as rule (rule.id)}
			<form method="POST" use:enhance>
				<input type="hidden" name="id" value={rule.id} />
				<label>Rule <input name="title" required value={rule.title} maxlength="100" /></label>
				<label>
					Position <input
						name="position"
						type="number"
						min="1"
						max="10"
						required
						value={rule.position}
					/>
				</label>
				<label>
					Description <textarea name="text" required maxlength="1000" value={rule.text}></textarea>
				</label>
				{@render reason()}<Button type="submit" variant="primary" name="action" value="save_rule">
					Save rule
				</Button>
				{#if rule.id}<Button type="submit" name="action" value="delete_rule">
						Delete rule
					</Button>{/if}
			</form>
		{/each}
	{:else if current === 'Flairs'}
		<h2>Post flairs</h2>
		<p>
			Every post in this community picks one. Keep at least {POST_FLAIRS_MIN}; delete or rename the
			defaults freely.
		</p>
		{@render flairForms('post', data.postFlairs)}
		<h2>User flairs</h2>
		<p>Members can wear one of these in this community.</p>
		{@render flairForms('user', data.userFlairs)}
		<form method="POST" use:enhance>
			<label class="check">
				<input type="checkbox" name="required" checked={data.userFlairRequired} />
				Members must pick a user flair to join
			</label>
			{@render reason()}
			<Button type="submit" variant="primary" name="action" value="user_flair_required">
				Save
			</Button>
		</form>
	{:else if current === 'Mods'}
		<ul>
			{#each data.mods as mod (mod.id)}<li>
					{mod.handle}{mod.is_owner ? ' · Owner' : ''}
				</li>{:else}<li>No moderators.</li>{/each}
		</ul>
		{#if data.scope.owner}
			<form method="POST" use:enhance>
				<label>Handle <input name="handle" required /></label>
				{@render reason()}
				<Button type="submit" variant="primary" name="action" value="add_mod">Add moderator</Button>
				<Button type="submit" name="action" value="remove_mod">Remove moderator</Button>
			</form>
		{/if}
	{:else if current === 'Bans'}
		<ul>
			{#each data.bans as ban (ban.user_id)}<li>
					{ban.handle} · {ban.reason}{ban.expires_at ? ' · ' + date(ban.expires_at) : ''}
				</li>{:else}<li>No bans.</li>{/each}
		</ul>
		<form method="POST" use:enhance>
			<label>Handle <input name="handle" required /></label>
			<label>
				Duration in days (optional) <input name="days" type="number" min="1" max="365" />
			</label>
			{@render reason()}
			<Button type="submit" variant="primary" name="action" value="ban">Ban from community</Button>
			<Button type="submit" name="action" value="unban">Lift community ban</Button>
		</form>
	{:else if current === 'Settings'}
		<div class="privacy">
			<h2>Who can see this community</h2>
			{#if data.scope.visibility === 'private'}
				<p>
					Private: invite-only, hidden from the directory and search. Posts stay inside the
					community.
				</p>
				<div class="row">
					<Button variant="primary" onclick={makeInvite}>Copy invite link</Button>
					<Button onclick={revoke}>Stop all invite links</Button>
					{#if data.scope.owner}<Button variant="ghost" onclick={() => setVisibility('public')}>
							Make public
						</Button>{/if}
				</div>
				{#if invite}<p class="invite">{invite}</p>{/if}
			{:else}
				<p>Public: anyone can find and join it.</p>
				{#if data.scope.owner}<Button onclick={() => setVisibility('private')}>
						Make private
					</Button>{/if}
			{/if}
		</div>
		<form method="POST" use:enhance>
			<label>
				Description <textarea
					name="description"
					value={data.scope.description ?? ''}
					maxlength="1000"></textarea>
			</label>
			<label>
				Banner colour
				<select name="banner_color" value={banner.color}>
					{#each BANNER_COLORS as color (color)}<option value={color}>
							{color.replace('-', ' ')}
						</option>{/each}
				</select>
			</label>
			<label>
				Banner motif
				<select name="banner_motif" value={banner.motif}>
					{#each BANNER_MOTIFS as motif (motif)}<option value={motif}>{motif}</option>{/each}
				</select>
			</label>
			<fieldset>
				<legend>Allowed flairs</legend>
				{#each FLAIRS as flair (flair.id)}<label class="check">
						<input
							name="flairs"
							type="checkbox"
							value={flair.id}
							checked={allowedFlairs.includes(flair.id)}
						/>
						{flair.label}
					</label>{/each}
			</fieldset>
			<label class="check">
				<input name="mature" type="checkbox" checked={data.scope.allow_mature === 1} /> Allow Mature
			</label>
			{#if data.scope.owner}<label class="check">
					<input name="archived" type="checkbox" checked={data.scope.archived === 1} /> Archive
				</label>{:else if data.scope.archived === 1}<input
					type="hidden"
					name="archived"
					value="1"
				/>{/if}
			{@render reason()}<Button type="submit" variant="primary" name="action" value="settings">
				Save settings
			</Button>
		</form>
	{:else}
		<a href={'/c/' + data.scope.slug + '/modlog'}>Public modlog</a>
		<ul>
			{#each data.log.items as item, i (i)}<li>
					{date(item.created_at)} · {item.action.replaceAll('_', ' ')}
				</li>{:else}<li>No moderation actions.</li>{/each}
		</ul>
	{/if}
</section>

<style>
	.privacy {
		display: grid;
		gap: var(--space-3);
		margin-bottom: var(--space-6);
	}

	.privacy .row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.invite {
		overflow-wrap: anywhere;
		font-family: var(--font-code);
		font-size: var(--text-secondary);
	}

	.content,
	form,
	label {
		display: grid;
		gap: var(--space-2);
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
	}

	form {
		padding: var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	input,
	select,
	textarea {
		min-height: 44px;
		max-width: 100%;
		padding: var(--space-2);
		color: var(--text);
		background: var(--raised);
		border: 0;
	}

	label.check {
		display: flex;
		align-items: center;
	}

	p {
		overflow-wrap: anywhere;
	}
</style>
