<!--
  Community page (build-spec › Community page). Header: banner, name, one-liner, members,
  Join / Joined (menu: Leave, Mute, Block), Block, Share, notification level, RSS link.
  Tabs: Posts (Hot, Active, New, Top, Controversial) and
  About (description, numbered rules, mods, created date, modlog). Composer pre-set to this
  community. States: archived (read-only), banned from this community, blocked by the member, Mature-enabled community
  behind a one-time 18+ notice, empty ("Be the first to post"), error, signed out.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { ChevronDown, Share2 } from '@lucide/svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Button from '#lib/components/Button.svelte';
	import Menu from '#lib/components/Menu.svelte';
	import Select from '#lib/components/Select.svelte';
	import ShareSheet from '#lib/components/ShareSheet.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import PostList from '#lib/components/post/PostList.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import JoinDialog from '#lib/components/community/JoinDialog.svelte';
	import CommunityFlairChip from '#lib/components/community/CommunityFlairChip.svelte';
	import CommunityFlairPicker from '#lib/components/community/CommunityFlairPicker.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { formatCount } from '#lib/shared/format.ts';
	import { NOTIFY_LEVELS } from '#lib/shared/communities.ts';
	import type { PostCardData } from '#lib/shared/view-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const c = $derived(data.community);

	let items = $state<PostCardData[]>([]);
	let pinned = $state<PostCardData[]>([]);
	let cursor = $state<string | null>(null);
	let joined = $state(false);
	let muted = $state(false);
	let blocked = $state(false);
	let level = $state('highlights');
	let members = $state(0);
	let busy = $state(false);
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	let shareOpen = $state(false);
	let rulesOpen = $state(false);
	let matureOk = $state(true);
	let joinOpen = $state(false);
	let needsTerms = $state(false);
	let myFlair = $state<string | null>(null);
	let flairOpen = $state(false);
	let flairPick = $state<string | null>(null);
	let flairSaving = $state(false);
	let flairProblem = $state<string | null>(null);
	let savedLevel = '';
	$effect.pre(() => {
		items = data.feed?.items ?? [];
		pinned = data.feed?.pinned ?? [];
		cursor = data.feed?.nextCursor ?? null;
		joined = !!data.membership;
		muted = data.membership?.muted ?? false;
		blocked = data.blocked;
		level = data.membership?.notifyLevel ?? 'highlights';
		savedLevel = level;
		needsTerms = data.membership?.needsTerms ?? false;
		myFlair = data.membership?.userFlairId ?? null;
		members = data.community.memberCount;
	});
	const MATURE_KEY = 'cleed.mature-community-ok';
	onMount(() => {
		if (c.allowMature && data.adult) {
			const ok = JSON.parse(localStorage.getItem(MATURE_KEY) ?? '[]') as string[];
			matureOk = ok.includes(c.slug);
		}
	});
	function acceptMature() {
		const ok = JSON.parse(localStorage.getItem(MATURE_KEY) ?? '[]') as string[];
		localStorage.setItem(MATURE_KEY, JSON.stringify([...ok, c.slug]));
		matureOk = true;
	}

	const base = $derived(`/c/${c.slug}`);
	const tabs = $derived([
		{ id: 'posts', label: 'Posts', href: base },
		{ id: 'about', label: 'About', href: `${base}?tab=about` }
	]);
	const sorts = $derived([
		{ id: 'hot', label: 'Hot', href: base },
		{ id: 'active', label: 'Active', href: `${base}?sort=active` },
		{ id: 'new', label: 'New', href: `${base}?sort=new` },
		{ id: 'top', label: 'Top', href: `${base}?sort=top` },
		{ id: 'controversial', label: 'Controversial', href: `${base}?sort=controversial` }
	]);
	const composeHref = $derived(
		data.signedIn
			? `/new?community=${c.id}`
			: `/signin?next=${encodeURIComponent(`/new?community=${c.id}`)}`
	);
	const canPost = $derived(!c.archived && !data.banned && !blocked);

	// Rules to accept or a flair to pick: the join dialog asks first.
	const hasTerms = $derived(data.rules.length > 0 || data.userFlairs.length > 0);
	const myFlairData = $derived(data.userFlairs.find((f) => f.id === myFlair) ?? null);
	function joined_(flair: string | null) {
		if (!joined) members += 1;
		joined = true;
		needsTerms = false;
		if (flair) myFlair = flair;
		toast('success', `Joined ${c.name}`);
	}
	async function saveFlair() {
		flairSaving = true;
		flairProblem = null;
		const res = await api(`/communities/${c.slug}/membership`, {
			method: 'PATCH',
			body: { userFlairId: flairPick }
		});
		flairSaving = false;
		if (!res.ok) return void (flairProblem = res.message);
		myFlair = flairPick;
		flairOpen = false;
		toast('success', 'Flair saved');
	}
	async function join() {
		if (hasTerms) return void (joinOpen = true);
		busy = true;
		const res = await api(`/communities/${c.slug}/join`, { method: 'POST' });
		busy = false;
		if (!res.ok) return void toast('error', res.message);
		joined = true;
		members += 1;
		toast('success', `Joined ${c.name}`);
	}
	async function joinGroup(id: string) {
		const res = await api<{ id: string }>(`/groups/${id}/join`, { method: 'POST' });
		if (!res.ok) {
			// Messages starts with "How messages work"; after that the Join works.
			if (res.code === 'dm_terms_required') return void goto('/messages');
			return void toast('error', res.message);
		}
		await goto(`/messages/${id}`);
	}
	async function setBlocked(on: boolean) {
		busy = true;
		const res = await api(`/communities/${c.slug}/block`, { method: on ? 'PUT' : 'DELETE' });
		busy = false;
		if (!res.ok) return void toast('error', res.message);
		blocked = on;
		if (on && joined) {
			joined = false;
			members = Math.max(0, members - 1);
		}
		toast('success', on ? `Blocked c/${c.slug}` : `Unblocked c/${c.slug}`);
		if (!on) await invalidateAll();
	}
	async function menu(id: string) {
		if (id === 'flair') {
			flairPick = myFlair;
			flairProblem = null;
			flairOpen = true;
		} else if (id === 'block') {
			await setBlocked(true);
		} else if (id === 'leave') {
			const res = await api(`/communities/${c.slug}/leave`, { method: 'POST' });
			if (!res.ok) return void toast('error', res.message);
			joined = false;
			members = Math.max(0, members - 1);
			toast('success', `Left ${c.name}`);
		} else if (id === 'mute' || id === 'unmute') {
			const on = id === 'mute';
			const res = await api(`/communities/${c.slug}/membership`, {
				method: 'PATCH',
				body: { muted: on }
			});
			if (!res.ok) return void toast('error', res.message);
			muted = on;
			toast('success', on ? 'Muted' : 'Unmuted');
		}
	}
	$effect(() => {
		if (!joined || level === savedLevel) return;
		const next = level;
		savedLevel = next;
		void api(`/communities/${c.slug}/membership`, {
			method: 'PATCH',
			body: { notifyLevel: next }
		}).then((res) => (res.ok ? toast('success', 'Saved') : toast('error', res.message)));
	});

	async function more() {
		if (!cursor) return;
		loading = true;
		const res = await api<{ items: PostCardData[]; nextCursor: string | null }>(
			`/communities/${c.slug}/posts?sort=${data.sort}&cursor=${encodeURIComponent(cursor)}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		moreError = null;
		// Pinned posts and posts already on the page don't repeat on later pages (L2).
		const seen = new Set([...items, ...pinned].map((p) => p.id));
		items = [...items, ...res.data.items.filter((p) => !seen.has(p.id))];
		cursor = res.data.nextCursor;
	}
	const date = (at: number) =>
		new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
</script>

<svelte:head>
	<title>{c.name} · Communities · cleed.</title>
	<meta name="description" content={c.oneLiner || c.description.slice(0, 160)} />
	<link rel="canonical" href={base} />
	{#if !c.private}
		<link
			rel="alternate"
			type="application/rss+xml"
			title="{c.name} · cleed."
			href="{base}/rss.xml"
		/>
	{/if}
</svelte:head>

<section class="community" aria-labelledby="c-h">
	<header class="head">
		<div class="banner tone-{c.banner.color}" aria-hidden="true">
			<span class="m1"></span><span class="m2"></span><span class="m3"></span>
		</div>
		<div class="title">
			<h1 id="c-h">{c.name}</h1>
			<p class="slug muted">c/{c.slug}{c.official ? ' · Official' : ''}</p>
			{#if c.oneLiner}<p class="one">{c.oneLiner}</p>{/if}
			<p class="muted">
				{#if c.private}Private ·
				{/if}{formatCount(members)} members · {formatCount(c.postsThisWeek)} posts this week
			</p>
		</div>
		<div class="actions">
			{#if !data.signedIn}
				<Button href="/signin?next={encodeURIComponent(base)}">Join</Button>
			{:else if blocked}
				<Button loading={busy} onclick={() => setBlocked(false)}>Unblock</Button>
			{:else if !joined}
				<Button loading={busy} onclick={join} disabled={c.archived}>Join</Button>
				{#if !data.canModerate}
					<Button variant="ghost" disabled={busy} onclick={() => setBlocked(true)}>Block</Button>
				{/if}
			{:else}
				<Menu
					label="Joined"
					items={[
						...(data.userFlairs.length ? [{ id: 'flair', label: 'Your flair' }] : []),
						{ id: muted ? 'unmute' : 'mute', label: muted ? 'Unmute' : 'Mute' },
						{ id: 'leave', label: 'Leave', danger: true },
						...(data.canModerate ? [] : [{ id: 'block', label: 'Block community', danger: true }])
					]}
					onselect={menu}
					triggerClass="joined"
				>
					{#snippet trigger()}Joined <ChevronDown
							size={16}
							strokeWidth={1.5}
							aria-hidden="true"
						/>{/snippet}
				</Menu>
			{/if}
			<Button variant="ghost" onclick={() => (shareOpen = true)}>
				{#snippet icon()}<Share2 size={16} strokeWidth={1.5} aria-hidden="true" />{/snippet}
				Share
			</Button>
			{#if data.canModerate}<Button variant="ghost" href="{base}/mod">Mod tools</Button>{/if}
		</div>
		{#if joined && myFlairData}
			<p class="my-flair muted">Your flair: <CommunityFlairChip flair={myFlairData} /></p>
		{/if}
		{#if joined}
			<div class="level">
				<Select
					label="Notifications"
					options={NOTIFY_LEVELS.map((l) => ({ value: l.id, label: l.label }))}
					bind:value={level}
				/>
			</div>
		{/if}
	</header>

	{#if blocked}
		<p class="notice" role="status">
			You blocked this community. Its posts stay out of your feeds and search.
		</p>
	{:else if c.archived}
		<p class="notice" role="status">
			Read-only since {c.archivedAt ? date(c.archivedAt) : 'it was archived'}.
		</p>
	{:else if data.banned}
		<p class="notice" role="status">
			You can read but not post. <a href="{base}?tab=about">Appeal to the mods</a>.
		</p>
	{:else if joined && needsTerms}
		<div class="notice terms" role="status">
			<p>
				{data.rules.length ? 'Accept the community rules' : 'Pick your flair'} to post here.
			</p>
			<Button size="sm" onclick={() => (joinOpen = true)}>Finish joining</Button>
		</div>
	{/if}

	{#if data.signedIn}
		<JoinDialog
			bind:open={joinOpen}
			slug={c.slug}
			name={c.name}
			rules={data.rules}
			userFlairs={data.userFlairs}
			userFlairRequired={c.userFlairRequired}
			finishing={joined}
			onjoined={joined_}
		/>
		<Dialog
			bind:open={flairOpen}
			title="Your flair in c/{c.slug}"
			variant="confirm"
			confirmLabel="Save"
			submitting={flairSaving}
			error={flairProblem}
			onconfirm={saveFlair}
		>
			<CommunityFlairPicker
				label="Pick a flair"
				flairs={data.userFlairs}
				bind:value={flairPick}
				allowNone={!c.userFlairRequired}
			/>
		</Dialog>
	{/if}

	{#if joined && (data.groups.length || data.canModerate)}
		<section class="groups" aria-labelledby="groups-h">
			<h2 id="groups-h">Group chats</h2>
			{#if data.groups.length}
				<ul>
					{#each data.groups as g (g.id)}
						<li>
							<span class="g-name">{g.name}</span>
							<span class="muted">{formatCount(g.members)} members</span>
							{#if g.joined}
								<Button size="sm" href="/messages/{g.id}">Open</Button>
							{:else}
								<Button size="sm" onclick={() => joinGroup(g.id)}>Join chat</Button>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">No group chats yet.</p>
			{/if}
			{#if data.canModerate}
				<Button size="sm" variant="ghost" href="/messages/new-group?community={c.slug}">
					Start a group chat
				</Button>
			{/if}
		</section>
	{/if}

	<Tabs {tabs} active={data.tab} label="Community sections" />

	{#if data.tab === 'about'}
		<div class="about">
			{#if c.description}<p>{c.description}</p>{/if}
			<h2>Rules</h2>
			{#if data.rules.length}
				<ol class="rules">
					{#each data.rules as r (r.id)}<li>
							<strong>{r.title}</strong><span>{r.text}</span>
						</li>{/each}
				</ol>
			{:else}
				<p class="muted">Cleed’s Community Guidelines apply.</p>
			{/if}
			<h2>Post flairs</h2>
			<p class="flair-list">
				{#each data.postFlairs as f (f.id)}<CommunityFlairChip flair={f} />{/each}
			</p>
			{#if data.userFlairs.length}
				<h2>User flairs{c.userFlairRequired ? ' (required to join)' : ''}</h2>
				<p class="flair-list">
					{#each data.userFlairs as f (f.id)}<CommunityFlairChip flair={f} />{/each}
				</p>
			{/if}
			<h2>Mods</h2>
			{#if data.mods.length}
				<ul class="mods">
					{#each data.mods as m (m.handle)}
						<li><a href="/@{m.handle}">{m.name}</a>{m.owner ? ' · Owner' : ''}</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">Moderated by Cleed’s admins.</p>
			{/if}
			<p class="muted">
				Created {date(c.createdAt)} · <a href="{base}/modlog">Modlog</a>{#if !c.private}
					· <a href="{base}/rss.xml">RSS feed</a>{/if} · Legal complaints go to
				<a href="/legal/grievance">Cleed’s grievance officer</a>.
			</p>
		</div>
	{:else if c.allowMature && data.adult && !matureOk}
		<div class="mature">
			<h2>This community allows Mature posts</h2>
			<p>Mature posts stay blurred until you tap them. You must be 18 or over.</p>
			<Button variant="primary" onclick={acceptMature}>I’m 18+, continue</Button>
		</div>
	{:else}
		{#if canPost}
			<div class="compose">
				<Button variant="primary" href={composeHref}>Post in {c.name}</Button>
				{#if data.rules.length}
					<button
						type="button"
						class="rules-toggle"
						aria-expanded={rulesOpen}
						aria-controls="rules-box"
						onclick={() => (rulesOpen = !rulesOpen)}
					>
						Rules ({data.rules.length})
						<ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
					</button>
				{/if}
			</div>
			{#if rulesOpen}
				<ol class="rules" id="rules-box">
					{#each data.rules as r (r.id)}<li>
							<strong>{r.title}</strong><span>{r.text}</span>
						</li>{/each}
				</ol>
			{/if}
		{/if}
		<Tabs variant="segmented" tabs={sorts} active={data.sort} label="Sort posts" />
		{#if data.failed}
			<EmptyState
				illustration="server-error"
				title="Posts aren’t loading"
				text="Something broke on our side. It's been logged."
			>
				{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
			</EmptyState>
		{:else if blocked}
			<EmptyState
				illustration="empty-feed"
				title="Community blocked"
				text="Unblock it to see its posts again."
			/>
		{:else if !items.length && !pinned.length}
			<EmptyState illustration="empty-feed" title="Be the first to post" text="Nothing here yet." />
		{:else}
			{#if pinned.length}
				<h2 class="visually-hidden">Pinned</h2>
				<PostList
					bind:items={pinned}
					canSeeMature={data.canSeeMature}
					canDownvote={data.canDownvote}
					label="Pinned posts"
				/>
			{/if}
			<PostList
				bind:items
				canSeeMature={data.canSeeMature}
				canDownvote={data.canDownvote}
				label="Posts"
			/>
			<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
		{/if}
	{/if}
</section>

<ShareSheet bind:open={shareOpen} url="{data.origin}{base}" title={c.name} />

<style>
	.community {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	.head {
		display: grid;
		gap: var(--space-3);
		overflow: hidden;
		border-radius: var(--radius-card);
		background: var(--surface);
		padding-bottom: var(--space-4);
	}

	.head > :not(.banner) {
		padding: 0 var(--space-4);
	}

	.banner {
		position: relative;
		height: 88px;
		overflow: hidden;
		background: var(--raised);
	}

	.banner span {
		position: absolute;
		display: block;
		border-radius: var(--radius-full);
		opacity: 0.85;
	}

	.m1 {
		top: -20px;
		left: 8%;
		width: 90px;
		height: 90px;
	}

	.m2 {
		top: 30px;
		left: 45%;
		width: 50px;
		height: 50px;
	}

	.m3 {
		top: -10px;
		right: 6%;
		width: 70px;
		height: 70px;
	}

	.tone-terracotta span {
		background: var(--terracotta);
	}

	.tone-ochre span {
		background: var(--ochre);
	}

	.tone-olive span {
		background: var(--olive);
	}

	.tone-dusty-blue span {
		background: var(--dusty-blue);
	}

	.tone-clay span {
		background: var(--clay);
	}

	.title {
		display: grid;
		gap: var(--space-1);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		overflow-wrap: anywhere;
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.actions :global(.joined) {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--tap);
		padding: 0 var(--space-4);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--selected);
		color: var(--paper);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.level {
		max-width: 280px;
	}

	.notice {
		padding: var(--space-3);
		border-radius: var(--radius-input);
		background: var(--fill);
		color: var(--ochre-text);
	}

	.notice a {
		color: inherit;
	}

	.about,
	.mature {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.mature {
		justify-items: start;
	}

	.rules {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding-left: var(--space-5);
	}

	.rules li {
		display: grid;
		gap: 2px;
	}

	.rules span {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.mods {
		margin: 0;
		padding-left: var(--space-5);
	}

	a {
		color: var(--dusty-blue-text);
	}

	.compose {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.flair-list {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin: 0;
	}

	.my-flair {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
	}

	.terms {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.terms p {
		margin: 0;
	}

	.rules-toggle {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		cursor: pointer;
	}

	.rules-toggle:hover {
		background: var(--hover);
	}

	.groups {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--fill);
	}

	.groups h2 {
		margin: 0;
		font-size: var(--text-secondary);
	}

	.groups ul {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.groups li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.g-name {
		flex: 1 1 auto;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
</style>
