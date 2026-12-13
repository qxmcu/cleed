<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import Select from '#lib/components/Select.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const hub = $derived(data.hub);
	let following = $derived(data.following);

	async function toggleFollow() {
		const on = !following;
		following = on;
		const res = await api('/follow', {
			method: on ? 'POST' : 'DELETE',
			body: { type: 'hub', id: hub.id }
		});
		if (!res.ok) {
			following = !on;
			toast('error', res.message);
		} else toast('success', on ? 'You’ll hear about new devlogs' : 'Unfollowed');
	}

	let editOpen = $state(false);
	let name = $state('');
	let description = $state('');
	let saving = $state(false);
	let editError = $state<string | null>(null);
	function openEdit() {
		name = hub.name;
		description = hub.description ?? '';
		editOpen = true;
	}
	async function save() {
		saving = true;
		editError = null;
		const res = await api(`/hubs/${hub.id}`, { method: 'PATCH', body: { name, description } });
		saving = false;
		if (!res.ok) return void (editError = res.message);
		editOpen = false;
		await invalidateAll();
	}

	async function archive() {
		const res = await api(`/hubs/${hub.id}`, {
			method: 'PATCH',
			body: { archived: !hub.archived }
		});
		if (!res.ok) return void toast('error', res.message);
		toast('success', hub.archived ? 'Hub restored' : 'Hub archived');
		await invalidateAll();
	}

	let addOpen = $state(false);
	let pick = $state('');
	let adding = $state(false);
	let addError = $state<string | null>(null);
	async function addPost() {
		if (!pick) return void (addError = 'Pick a post.');
		adding = true;
		const res = await api(`/hubs/${hub.id}/posts`, { body: { postId: pick } });
		adding = false;
		if (!res.ok) return void (addError = res.message);
		addOpen = false;
		pick = '';
		await invalidateAll();
	}
</script>

<svelte:head><title>{hub.name} · cleed.</title></svelte:head>

<div class="hub">
	<header>
		<p class="kind">Project hub</p>
		<h1>{hub.name}</h1>
		{#if hub.archived}<p class="notice">Archived. Read-only.</p>{/if}
		{#if hub.description}<p class="desc">{hub.description}</p>{/if}
		<p class="muted">
			By <a href="/@{data.owner.handle}">{data.owner.name}</a>
			{#if data.collaborators.length}
				with {#each data.collaborators as c, i (c.handle)}{i ? ', ' : ''}<a href="/@{c.handle}">
						{c.name}
					</a>{/each}
			{/if}
		</p>
		{#if data.stack.length}
			<ul class="stack" aria-label="Stack">
				{#each data.stack as t (t)}<li><a href="/stack/{encodeURIComponent(t)}">{t}</a></li>{/each}
			</ul>
		{/if}
		<div class="actions">
			{#if data.isOwner}
				{#if !hub.archived}
					<Button size="sm" variant="primary" href="/new?type=devlog&hub={hub.id}">
						New devlog
					</Button>
					<Button size="sm" onclick={openEdit}>Edit</Button>
					<Button size="sm" variant="ghost" onclick={() => (addOpen = true)}>
						Add existing post
					</Button>
				{/if}
				<Button size="sm" variant="ghost" onclick={archive}>
					{hub.archived ? 'Restore hub' : 'Archive hub'}
				</Button>
			{:else if data.signedIn}
				<Button size="sm" variant={following ? 'secondary' : 'primary'} onclick={toggleFollow}>
					{following ? 'Following hub' : 'Follow hub'}
				</Button>
			{:else}
				<Button size="sm" href="/signin?next=/hub/{hub.slug}">Sign in to follow</Button>
			{/if}
		</div>
	</header>

	{#if data.latestBuild}
		<a class="latest" href={data.latestBuild.url}>
			<span class="muted">Latest build</span>
			<strong>{data.latestBuild.name}</strong>
			<span>{data.latestBuild.oneLiner}</span>
		</a>
	{/if}

	<section aria-labelledby="tl-title">
		<h2 id="tl-title">Timeline</h2>
		{#if !data.timeline.items.length}
			<EmptyState
				illustration="empty-builds"
				title="Nothing here yet"
				text={data.isOwner
					? 'Post a devlog or add an existing build to start the timeline.'
					: 'The builder hasn’t posted in this hub yet.'}
			/>
		{:else}
			<ol class="timeline">
				{#each data.timeline.items as t (t.id)}
					<li>
						<span class="dot" aria-hidden="true"></span>
						<div>
							<p class="muted">
								{t.type === 'build' ? 'Build' : 'Devlog'} · <RelativeTime at={t.createdAt} /> · {t.commentCount}
								comments
							</p>
							<a href={t.url}>{t.title}</a>
							{#if t.excerpt}<p class="ex">{t.excerpt}</p>{/if}
						</div>
					</li>
				{/each}
			</ol>
			{#if data.timeline.nextCursor}
				<a
					class="more"
					href="/hub/{hub.slug}?cursor={encodeURIComponent(data.timeline.nextCursor)}"
				>
					Older posts
				</a>
			{/if}
		{/if}
	</section>
</div>

<Dialog
	bind:open={editOpen}
	title="Edit hub"
	variant="confirm"
	confirmLabel="Save"
	submitting={saving}
	error={editError}
	onconfirm={save}
>
	<div class="form">
		<TextField label="Name" bind:value={name} maxlength={60} />
		<TextField
			label="Description"
			kind="multiline"
			rows={4}
			bind:value={description}
			maxlength={500}
		/>
	</div>
</Dialog>

<Dialog
	bind:open={addOpen}
	title="Add existing post"
	variant="confirm"
	confirmLabel="Add to hub"
	submitting={adding}
	error={addError}
	onconfirm={addPost}
>
	{#if data.candidates.length}
		<Select
			label="Your builds and devlogs"
			bind:value={pick}
			options={[
				{ value: '', label: 'Pick a post' },
				...data.candidates.map((c) => ({ value: c.id, label: c.label }))
			]}
		/>
	{:else}
		<p>All your builds and devlogs are already in a hub.</p>
	{/if}
</Dialog>

<style>
	.hub {
		display: grid;
		gap: var(--space-5);
		padding: var(--space-4) 0 var(--space-7);
		max-width: var(--max-text);
		min-width: 0;
	}

	header {
		display: grid;
		gap: var(--space-2);
	}

	.kind,
	.muted {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		overflow-wrap: anywhere;
	}

	h2 {
		margin: 0 0 var(--space-3);
		font-family: var(--font-heading);
		font-size: var(--text-small-heading);
	}

	.desc,
	.notice {
		margin: 0;
	}

	.notice {
		color: var(--ochre-text);
	}

	.stack {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.stack a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		background: var(--surface);
		color: var(--paper);
		font-size: var(--text-secondary);
		text-decoration: none;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.latest {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--paper);
		text-decoration: none;
	}

	.latest:hover {
		background: var(--hover);
	}

	.latest:active {
		background: var(--pressed);
	}

	.timeline {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-4);
	}

	.timeline li {
		display: grid;
		grid-template-columns: 12px 1fr;
		gap: var(--space-3);
	}

	.dot {
		width: 8px;
		height: 8px;
		margin-top: 6px;
		border-radius: var(--radius-full);
		background: var(--paper);
	}

	.timeline p {
		margin: 0;
	}

	.ex {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.form {
		display: grid;
		gap: var(--space-3);
	}

	.more {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
	}
</style>
