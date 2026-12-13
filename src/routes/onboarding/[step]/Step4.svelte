<!-- Step 4, Follow people: suggested Builders by shared interests and city, plus official
     communities. "Follow all" picks everyone shown. -->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Skip from './Skip.svelte';
	import { submitStep } from './steps.ts';

	type Props = {
		people: {
			id: string;
			handle: string;
			displayName: string;
			avatarKey: string | null;
			oneLiner: string | null;
		}[];
		communities: {
			id: string;
			slug: string;
			name: string;
			oneLiner: string | null;
			memberCount: number;
		}[];
	};
	let { people, communities }: Props = $props();
	let follow = $state<string[]>([]);
	let join = $state<string[]>([]);
	let busy = $state(false);
	let error = $state('');
	const flip = (list: string[], id: string) =>
		list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		const res = await submitStep(4, { follow, join });
		busy = false;
		if (!res.ok) error = res.message;
	}
</script>

<form onsubmit={submit}>
	{#if people.length}
		<div class="head">
			<h2>Builders you might like</h2>
			<Button variant="ghost" size="sm" onclick={() => (follow = people.map((p) => p.id))}>
				Follow all
			</Button>
		</div>
		<ul class="list">
			{#each people as p (p.id)}
				<li>
					<Avatar name={p.displayName} size={48} decorative />
					<div class="who">
						<span class="name">{p.displayName}</span>
						<span class="sub">@{p.handle}{p.oneLiner ? ` · ${p.oneLiner}` : ''}</span>
					</div>
					<button
						type="button"
						class="toggle"
						aria-pressed={follow.includes(p.id)}
						aria-label={`${follow.includes(p.id) ? 'Unfollow' : 'Follow'} ${p.displayName}`}
						onclick={() => (follow = flip(follow, p.id))}
					>
						{follow.includes(p.id) ? 'Following' : 'Follow'}
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="sub">
			No suggestions yet. As more builders join, they'll show up here and in your feed.
		</p>
	{/if}

	{#if communities.length}
		<h2>Communities</h2>
		<ul class="list">
			{#each communities as c (c.id)}
				<li>
					<div class="who">
						<span class="name">{c.name}</span>
						<span class="sub">{c.memberCount} members{c.oneLiner ? ` · ${c.oneLiner}` : ''}</span>
					</div>
					<button
						type="button"
						class="toggle"
						aria-pressed={join.includes(c.id)}
						aria-label={`${join.includes(c.id) ? 'Leave' : 'Join'} ${c.name}`}
						onclick={() => (join = flip(join, c.id))}
					>
						{join.includes(c.id) ? 'Joined' : 'Join'}
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<Button type="submit" variant="primary" full loading={busy} needsNetwork>Continue</Button>
	<Skip step={4} />
</form>

<style>
	form {
		display: grid;
		gap: var(--space-4);
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	h2 {
		font-size: var(--text-body);
		font-family: var(--font-body);
		margin: 0;
	}

	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.list li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		background: var(--surface);
		border-radius: var(--radius-card);
		padding: var(--space-3);
	}

	.who {
		display: grid;
		flex: 1;
		min-width: 0;
	}

	.name {
		font-weight: 600;
	}

	.sub {
		color: var(--muted);
		font-size: var(--text-secondary);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.toggle {
		min-height: var(--tap);
		min-width: 96px;
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font: inherit;
		cursor: pointer;
	}

	.toggle:hover {
		background: var(--hover);
	}

	.toggle:active {
		background: var(--pressed);
	}

	.toggle[aria-pressed='true'] {
		background: var(--selected);
	}

	.toggle:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.error {
		color: var(--terracotta-text);
		margin: 0;
	}
</style>
