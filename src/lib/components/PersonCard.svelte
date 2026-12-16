<!-- Person card: avatar, name, handle, badges, bio, Follow / Following. -->
<script lang="ts">
	import type { PersonCardData } from '#lib/shared/view-types.ts';
	import Avatar from './Avatar.svelte';
	import Badge from './Badge.svelte';
	import Button from './Button.svelte';

	type Props = {
		person: PersonCardData;
		signedIn?: boolean;
		ontoggle?: () => void;
		busy?: boolean;
	};
	let { person, signedIn = true, ontoggle, busy = false }: Props = $props();
</script>

<article class="person" aria-labelledby="p-{person.handle}">
	<Avatar name={person.name} src={person.avatarUrl} size={48} decorative />
	<div class="body">
		<h3 id="p-{person.handle}"><a href="/@{person.handle}">{person.name}</a></h3>
		<p class="handle">
			@{person.handle}{#if person.city}
				· {person.city}{/if} · {person.builds} builds
		</p>
		{#if person.badges?.length}
			<div class="badges">
				{#each person.badges as b (b)}<Badge kind={b} />{/each}
			</div>
		{/if}
		{#if person.bio}<p class="bio">{person.bio}</p>{/if}
	</div>
	{#if !person.isSelf}
		{#if signedIn}
			<Button size="sm" loading={busy} aria-pressed={person.following} onclick={ontoggle}>
				{person.following ? 'Following' : 'Follow'}
			</Button>
		{:else}
			<Button size="sm" href="/signin?next=/@{person.handle}">Follow</Button>
		{/if}
	{/if}
</article>

<style>
	.person {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		padding: var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
	}

	.body {
		display: grid;
		flex: 1;
		gap: var(--space-1);
		min-width: 0;
	}

	h3 {
		margin: 0;
		font-family: var(--font-body);
		font-size: var(--text-body);
		font-weight: 600;
	}

	h3 a {
		color: var(--text);
		text-decoration: none;
	}

	h3 a:hover {
		text-decoration: underline;
	}

	.handle,
	.bio {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.bio {
		font-size: var(--text-secondary);
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1);
	}

	.person :global(.btn[aria-pressed='true']) {
		background: var(--selected);
		font-weight: 600;
	}
</style>
