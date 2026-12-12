<!--
  Build card. Variants: large (featured), compact (lists). With cover or without (illustrated
  placeholder). Status: Idea / WIP / Launched.
-->
<script lang="ts">
	import { MessageSquareText, ArrowBigUp } from '@lucide/svelte';
	import type { BuildCardData, BuildStatus } from '#lib/shared/view-types.ts';
	import Image from './Image.svelte';
	import Illustration from './Illustration.svelte';
	import Avatar from './Avatar.svelte';

	type Props = { build: BuildCardData; variant?: 'large' | 'compact'; rank?: number };
	let { build, variant = 'large', rank }: Props = $props();
	const STATUS: Record<BuildStatus, string> = { idea: 'Idea', wip: 'WIP', launched: 'Launched' };
</script>

<article class="build {variant}" aria-labelledby="build-{build.id}">
	{#if variant === 'large'}
		<div class="cover">
			{#if build.cover}
				<Image {...build.cover} variant="cover" zoomable={false} />
			{:else}
				<div class="ph"><Illustration name="empty-builds" size="sm" /></div>
			{/if}
		</div>
	{/if}
	<div class="body">
		<div class="top">
			{#if rank}<span class="rank">{rank}.</span>{/if}
			<h3 id="build-{build.id}"><a href={build.url}>{build.name}</a></h3>
			<span class="status {build.status}">{STATUS[build.status]}</span>
		</div>
		<p class="one">{build.oneLiner}</p>
		<div class="foot">
			<a class="by" href="/@{build.builder.handle}">
				<Avatar name={build.builder.name} src={build.builder.avatarUrl} size={24} decorative />
				{build.builder.name}
			</a>
			{#if build.stack.length}
				<span class="stack">{build.stack.slice(0, variant === 'large' ? 4 : 2).join(' · ')}</span>
			{/if}
			<span class="spacer"></span>
			<span class="stat" aria-label="{build.score} points">
				<ArrowBigUp size={16} strokeWidth={1.5} aria-hidden="true" />{build.score}
			</span>
			<span class="stat" aria-label="{build.feedbackCount} feedback">
				<MessageSquareText size={16} strokeWidth={1.5} aria-hidden="true" />{build.feedbackCount}
			</span>
		</div>
	</div>
</article>

<style>
	.build {
		display: grid;
		overflow: hidden;
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.cover :global(.frame) {
		border-radius: 0;
	}

	.ph {
		display: grid;
		place-items: center;
		aspect-ratio: 16 / 9;
		background: var(--raised);
	}

	.body {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-4);
	}

	.compact .body {
		padding: var(--space-3) var(--space-4);
	}

	.top {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
	}

	.rank {
		color: var(--muted);
		font-weight: 600;
	}

	h3 {
		flex: 1;
		min-width: 0;
		margin: 0;
		font-size: var(--text-small-heading);
		line-height: var(--leading-heading);
	}

	.compact h3 {
		font-family: var(--font-body);
		font-size: var(--text-body);
		font-weight: 600;
	}

	h3 a {
		color: var(--paper);
		text-decoration: none;
	}

	h3 a:hover {
		text-decoration: underline;
	}

	.status {
		flex: none;
		padding: 2px var(--space-2);
		border-radius: var(--radius-full);
		background: var(--fill);
		font-size: var(--text-caption);
		font-weight: 600;
	}

	.status.launched {
		color: var(--olive-text);
	}

	.status.wip {
		color: var(--ochre-text);
	}

	.status.idea {
		color: var(--dusty-blue-text);
	}

	.one {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.by {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		color: var(--paper);
		text-decoration: none;
	}

	.spacer {
		flex: 1;
	}

	.stat {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-variant-numeric: tabular-nums;
	}
</style>
