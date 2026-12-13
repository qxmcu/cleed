<!--
  Group info: members with roles, and for the owner and mods: add people by handle, rename,
  remove members; the owner also makes or unmakes moderators. Everyone can leave.
  States: loading, error, list (invited people marked), saving.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import Dialog from '../Dialog.svelte';
	import Button from '../Button.svelte';
	import TextField from '../TextField.svelte';
	import Spinner from '../Spinner.svelte';
	import { api } from '#lib/client/api.ts';
	import { toast } from '../toast.svelte.ts';
	import type { GroupInfo } from '#lib/server/dm/service.ts';

	type Member = {
		id: string;
		handle: string;
		name: string;
		role: 'owner' | 'mod' | 'member';
		invited: boolean;
		me: boolean;
	};
	type Props = {
		open?: boolean;
		id: string;
		group: GroupInfo;
		onchange: () => void;
		onleave: () => void;
	};
	let { open = $bindable(false), id, group, onchange, onleave }: Props = $props();

	let members = $state<Member[]>([]);
	let canManage = $state(false);
	let role = $state<Member['role']>('member');
	let loading = $state(false);
	let error = $state<string | null>(null);
	let handles = $state('');
	let name = $state('');
	let adding = $state(false);

	async function load() {
		loading = true;
		error = null;
		const res = await api<{ members: Member[]; canManage: boolean; role: Member['role'] }>(
			`/groups/${id}/members`
		);
		loading = false;
		if (!res.ok) return void (error = res.message);
		members = res.data.members;
		canManage = res.data.canManage;
		role = res.data.role;
	}

	$effect(() => {
		if (!open) return;
		untrack(() => {
			name = group.name;
			void load();
		});
	});

	const REASONS: Record<string, string> = {
		not_found: 'no account with that handle',
		already_in: 'already in the group',
		unavailable: 'can’t be added',
		age: 'groups don’t mix under-18s and adults',
		must_follow_you: 'they need to follow you first',
		not_in_community: 'not in the community'
	};

	async function add() {
		const list = handles
			.split(/[\s,]+/)
			.map((h) => h.trim())
			.filter(Boolean);
		if (!list.length) return;
		adding = true;
		const res = await api<{ added: string[]; skipped: { handle: string; reason: string }[] }>(
			`/groups/${id}/members`,
			{ body: { handles: list } }
		);
		adding = false;
		if (!res.ok) return void toast('error', res.message);
		handles = '';
		if (res.data.added.length) toast('success', `Invited ${res.data.added.length}.`);
		for (const s of res.data.skipped)
			toast('info', `@${s.handle}: ${REASONS[s.reason] ?? 'can’t be added'}`);
		await load();
	}

	async function rename() {
		if (!name.trim() || name.trim() === group.name) return;
		const res = await api(`/groups/${id}/name`, { method: 'PUT', body: { name } });
		if (!res.ok) return void toast('error', res.message);
		onchange();
	}

	async function remove(m: Member) {
		const res = await api(`/groups/${id}/members/${m.id}`, { method: 'DELETE' });
		if (!res.ok) return void toast('error', res.message);
		await load();
		onchange();
	}

	async function setRole(m: Member, next: 'mod' | 'member') {
		const res = await api(`/groups/${id}/members/${m.id}/role`, {
			method: 'PUT',
			body: { role: next }
		});
		if (!res.ok) return void toast('error', res.message);
		await load();
	}

	async function leave() {
		const res = await api(`/groups/${id}/leave`, { method: 'POST' });
		if (!res.ok) return void toast('error', res.message);
		open = false;
		onleave();
	}

	const label = { owner: 'Owner', mod: 'Moderator', member: '' } as const;
</script>

<Dialog bind:open title={group.name} size="md">
	<p class="sub">
		{group.memberCount}
		{group.memberCount === 1 ? 'member' : 'members'}{#if group.community}
			· <a href="/c/{group.community.slug}">c/{group.community.slug}</a>{/if}
		· {group.access === 'community' ? 'Open to the community' : 'Private, invite only'}
	</p>

	{#if canManage}
		<form class="row" onsubmit={(e) => (e.preventDefault(), rename())}>
			<TextField label="Group name" bind:value={name} maxlength={60} />
			<Button type="submit" size="sm">Rename</Button>
		</form>
		<form class="row" onsubmit={(e) => (e.preventDefault(), add())}>
			<TextField label="Add people (handles, comma separated)" bind:value={handles} />
			<Button type="submit" size="sm" loading={adding}>Invite</Button>
		</form>
	{/if}

	{#if loading && !members.length}
		<p class="state" role="status"><Spinner /> Loading members…</p>
	{:else if error}
		<p class="state" role="alert">{error} <Button size="sm" onclick={load}>Try again</Button></p>
	{:else}
		<ul class="members" aria-label="Members">
			{#each members as m (m.id)}
				<li>
					<span class="who">
						<a href="/@{m.handle}">{m.name}</a>
						<span class="tag">
							{label[m.role]}{m.invited ? 'Invited' : ''}{m.me ? ' (you)' : ''}
						</span>
					</span>
					{#if !m.me && canManage && m.role !== 'owner' && (role === 'owner' || m.role === 'member')}
						{#if role === 'owner' && !m.invited}
							<Button
								size="sm"
								variant="ghost"
								onclick={() => setRole(m, m.role === 'mod' ? 'member' : 'mod')}
							>
								{m.role === 'mod' ? 'Remove mod' : 'Make mod'}
							</Button>
						{/if}
						<Button size="sm" variant="danger" onclick={() => remove(m)}>Remove</Button>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	<Button variant="danger" onclick={leave}>Leave group</Button>
</Dialog>

<style>
	.sub {
		margin: 0 0 var(--space-3);
		font-size: var(--text-secondary);
		color: var(--muted);
	}

	.sub a {
		color: inherit;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: end;
		margin-bottom: var(--space-3);
	}

	.row :global(> :first-child) {
		flex: 1 1 14rem;
	}

	.members {
		display: grid;
		gap: var(--space-1);
		margin: 0 0 var(--space-4);
		padding: 0;
		list-style: none;
	}

	.members li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
		min-height: var(--tap);
	}

	.who {
		flex: 1 1 auto;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.who a {
		color: inherit;
	}

	.who a:focus-visible,
	.sub a:focus-visible {
		outline: var(--focus-ring);
	}

	.tag {
		margin-left: var(--space-1);
		font-size: var(--text-caption);
		color: var(--muted);
	}

	.state {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		color: var(--muted);
	}
</style>
