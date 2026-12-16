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
	<div class="banner tone-{community.banner?.color ?? 'olive'}" aria-hidden="true">
		<span class="m1"></span><span class="m2"></span><span class="m3"></span>
	</div>
	<div class="body">
		<h3 id="c-{community.slug}"><a href="/c/{community.slug}">{community.name}</a></h3>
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
		overflow: hidden;
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.banner {
		position: relative;
		height: 64px;
		overflow: hidden;
		background: var(--raised);
	}

	.banner span {
		position: absolute;
		display: block;
		border-radius: 40% 60% 55% 45%;
	}

	.m1 {
		top: -12px;
		left: 12%;
		width: 64px;
		height: 56px;
	}

	.m2 {
		top: 20px;
		left: 48%;
		width: 40px;
		height: 40px;
		opacity: 0.7;
	}

	.m3 {
		top: -8px;
		right: 8%;
		width: 52px;
		height: 44px;
	}

	.tone-terracotta span {
		background: var(--accent);
	}

	.tone-ochre span {
		background: var(--tone-ochre);
	}

	.tone-olive span {
		background: var(--tone-olive);
	}

	.tone-dusty-blue span {
		background: var(--tone-blue);
	}

	.tone-clay span {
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
