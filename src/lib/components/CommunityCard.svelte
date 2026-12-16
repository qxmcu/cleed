<!-- Community card: banner, name, one-liner, member count, posts this week, Join / Joined. -->
<script lang="ts">
	import type { CommunityCardData } from '#lib/shared/view-types.ts';
	import { formatCount } from '#lib/shared/format.ts';
	import Button from './Button.svelte';

	type Props = {
		community: CommunityCardData;
		signedIn?: boolean;
		ontoggle?: () => void;
		busy?: boolean;
	};
	let { community, signedIn = true, ontoggle, busy = false }: Props = $props();
</script>

<article class="community" aria-labelledby="c-{community.slug}">
	<div class="body">
		<div class="title">
			<span class="tile tone-{community.banner?.color ?? 'olive'}" aria-hidden="true">
				{community.name.slice(0, 1).toUpperCase()}
			</span>
			<h3 id="c-{community.slug}"><a href="/c/{community.slug}">{community.name}</a></h3>
		</div>
		<p class="one">{community.oneLiner}</p>
		<p class="stats">
			{formatCount(community.memberCount)} members · {formatCount(community.postsThisWeek)} posts this
			week
		</p>
		{#if signedIn}
			<Button
				size="sm"
				variant="secondary"
				loading={busy}
				aria-pressed={community.joined}
				onclick={ontoggle}
			>
				{community.joined ? 'Joined' : 'Join'}
			</Button>
		{:else}
			<Button size="sm" href="/signin?next=/c/{community.slug}">Join</Button>
		{/if}
	</div>
</article>

<style>
	.community {
		display: grid;
		min-width: 0;
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	.title {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}

	.tile {
		display: grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: var(--radius);
		background: var(--tone-olive);
		color: var(--text);
		font-family: var(--font-heading);
		font-size: var(--text-secondary);
		font-weight: 650;
	}

	.tile.tone-terracotta {
		background: var(--tone-terracotta);
	}

	.tile.tone-ochre {
		background: var(--tone-ochre);
	}

	.tile.tone-dusty-blue {
		background: var(--tone-blue);
	}

	.tile.tone-clay {
		background: var(--tone-clay);
	}

	.body {
		display: grid;
		justify-items: start;
		gap: var(--space-2);
		padding: var(--space-4);
	}

	h3 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	h3 a {
		color: var(--text);
		text-decoration: none;
	}

	h3 a:hover {
		text-decoration: underline;
	}

	.one,
	.stats {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.stats {
		font-size: var(--text-caption);
	}

	.body :global(.btn[aria-pressed='true']) {
		background: var(--selected);
		font-weight: 600;
	}
</style>
