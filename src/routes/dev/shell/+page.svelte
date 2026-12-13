<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import AppShell from '#lib/components/shell/AppShell.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import Button from '#lib/components/Button.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import PostCard from '#lib/components/PostCard.svelte';
	import BuildCard from '#lib/components/BuildCard.svelte';
	import type { PostCardData, ShellUser } from '#lib/shared/view-types.ts';

	let { data } = $props();
	let theme = $state(untrack(() => data.theme));
	const signedOut = $derived(page.url.searchParams.get('as') === 'visitor');

	const user: ShellUser = {
		handle: 'asha_r',
		name: 'Asha R.',
		isAdmin: true,
		modOf: [{ slug: 'kerala-builders', name: 'Kerala Builders' }],
		joined: [
			{ slug: 'kerala-builders', name: 'Kerala Builders', color: 'olive' },
			{ slug: 'cli', name: 'CLI & Systems', color: 'terracotta' },
			{ slug: 'indic', name: 'Indic Type & Tools', color: 'ochre' },
			{ slug: 'ai', name: 'AI Workflows', color: 'dusty-blue' }
		],
		unread: 12,
		dmUnread: 2
	};
	const NOW = Date.now();
	const posts: PostCardData[] = [1, 2, 3].map((n) => ({
		id: `s${n}`,
		url: `/p/s${n}/x`,
		kind: 'micro',
		flair: n === 2 ? 'discussion' : 'show_and_tell',
		title: n === 2 ? 'How do you get your first 10 users as a student?' : 'Monsoon Alerts CLI',
		excerpt: 'Rain warnings for Kerala districts in your terminal.',
		author: { handle: 'meera', name: 'Meera K.', badges: ['builder'] },
		createdAt: NOW - n * 3_600_000,
		score: 40 - n,
		commentCount: 10 + n,
		feedbackCount: n === 2 ? null : 8,
		status: 'live'
	}));
	let tab = $state('latest');
</script>

<svelte:head>
	<title>Shell · cleed. (dev)</title><meta name="robots" content="noindex" />
</svelte:head>

<AppShell user={signedOut ? null : user} path="/" csrfToken={data.csrfToken} showRail bind:theme>
	{#snippet banner()}
		<Banner kind="terms" ondismiss={() => {}}>
			<p>Terms updated. <a href="/legal/terms">See what changed</a>.</p>
		</Banner>
	{/snippet}
	{#snippet rail()}
		<section class="card" aria-labelledby="sf">
			<h2 id="sf">Ship Friday this week</h2>
			<BuildCard
				variant="compact"
				rank={1}
				build={{
					id: 'r1',
					url: '/b/r1/x',
					name: 'Monsoon Alerts CLI',
					oneLiner: 'Rain warnings in your terminal.',
					status: 'launched',
					builder: { handle: 'asha_r', name: 'Asha R.' },
					stack: ['Rust'],
					score: 42,
					feedbackCount: 8
				}}
			/>
		</section>
	{/snippet}
	<h1 class="visually-hidden">Home</h1>
	<Tabs
		label="Feed"
		bind:active={tab}
		tabs={[
			{ id: 'following', label: 'Following' },
			{ id: 'latest', label: 'Latest' },
			{ id: 'top', label: 'Top' },
			{ id: 'discussions', label: 'Discussions' },
			{ id: 'ship', label: 'Ship Friday' }
		]}
	/>
	{#each posts as p (p.id)}<PostCard post={p} />{/each}
	<Button href="?as=visitor">View signed out</Button>
</AppShell>

<style>
	.card {
		display: grid;
		gap: var(--space-3);
	}

	h2 {
		margin: 0;
		font-size: var(--text-small-heading);
	}
</style>
