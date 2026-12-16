<!--
  Portfolio profile (build-spec › Portfolio profile). States: own / someone else's, signed out,
  blocked by the viewer, suspended member, teen (noindex, no age), new member with no builds.
  Download PDF prints a single-page layout (see the print styles below).
-->
<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { ArrowDown, ArrowUp, Ellipsis, GripVertical, MapPin, Share2 } from '@lucide/svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import BuildCard from '#lib/components/BuildCard.svelte';
	import Button from '#lib/components/Button.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import Mark from '#lib/components/Mark.svelte';
	import Menu, { type MenuItem } from '#lib/components/Menu.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import ReportDialog from '#lib/components/ReportDialog.svelte';
	import ShareSheet from '#lib/components/ShareSheet.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import Cover from '#lib/components/profile/Cover.svelte';
	import Career from '#lib/components/profile/Career.svelte';
	import { api } from '#lib/client/api.ts';
	import { formatCount, istDateTime } from '#lib/shared/format.ts';
	import { sendReport } from '#lib/client/post-actions.ts';
	import { canModerate, openModeration } from '#lib/client/moderation.svelte.ts';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { REPORT_REASONS } from '#lib/shared/reports.ts';
	import { MARKS } from '#lib/shared/catalog.ts';
	import { SKILL_LEVELS } from '#lib/shared/career.ts';
	import type { BuildCardData } from '#lib/shared/view-types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const p = $derived(data.profile);
	const base = $derived(`/@${p.handle}`);
	const LINK_LABELS: Record<string, string> = {
		website: 'Website',
		github: 'GitHub',
		x: 'X',
		linkedin: 'LinkedIn',
		behance: 'Behance',
		dribbble: 'Dribbble',
		itchio: 'itch.io',
		youtube: 'YouTube'
	};
	const ACCENTS = ['terracotta', 'ochre', 'olive', 'dusty-blue', 'clay'] as const;
	const MOTIFS = ['leaf', 'spiral', 'sun', 'wave', 'comb', 'seed-pod'] as const;
	const BLOCKS = [
		['shipping', 'Shipping record'],
		['feedback', 'Feedback record'],
		['stack', 'Stack'],
		['communities', 'Communities']
	] as const;
	const joined = $derived(
		new Date(p.joinedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
	);
	const hidden = $derived(p.suspended || data.blocked);

	let following = $derived(data.viewerFollows);
	async function follow() {
		const on = !following;
		following = on;
		const res = await api('/follow', {
			method: on ? 'POST' : 'DELETE',
			body: { type: 'user', id: p.id }
		});
		if (!res.ok) {
			following = !on;
			toast('error', res.message);
		}
	}

	let shareOpen = $state(false);
	let reportOpen = $state(false);
	const menu = $derived<MenuItem[]>([
		{ id: 'copy', label: 'Copy link' },
		...(data.signedIn && !data.own
			? [
					{ id: 'mute', label: 'Mute' },
					{ id: 'block', label: data.blocked ? 'Unblock' : 'Block' },
					{ id: 'report', label: 'Report', danger: true, separatorBefore: true }
				]
			: []),
		...(data.signedIn && !data.own && canModerate(null)
			? [{ id: 'moderate', label: 'Moderate', separatorBefore: true }]
			: [])
	]);
	async function action(id: string) {
		if (id === 'copy') {
			await navigator.clipboard
				?.writeText(new URL(base, location.origin).toString())
				.catch(() => undefined);
			toast('success', 'Link copied');
		} else if (id === 'mute') {
			const res = await api(`/mute/${p.id}`, { body: {} });
			toast(res.ok ? 'success' : 'error', res.ok ? `Muted @${p.handle}` : res.message);
		} else if (id === 'block') await toggleBlock();
		else if (id === 'report') reportOpen = true;
		else if (id === 'moderate') openModeration('user:' + p.id);
	}
	async function toggleBlock() {
		const res = await api(`/block/${p.id}`, { method: data.blocked ? 'DELETE' : 'POST', body: {} });
		if (!res.ok) return void toast('error', res.message);
		await invalidateAll();
	}

	// Featured builds: drag (or the arrow buttons) to reorder, Unpin, then Save.
	let editing = $state(false);
	let order = $state<BuildCardData[]>([]);
	let dragFrom = $state<number | null>(null);
	function startEdit() {
		order = [...data.featured];
		editing = true;
	}
	function move(from: number, to: number) {
		if (to < 0 || to >= order.length) return;
		const next = [...order];
		const [b] = next.splice(from, 1);
		next.splice(to, 0, b!);
		order = next;
	}
	async function saveOrder() {
		const res = await api('/me/featured', { method: 'PUT', body: { ids: order.map((b) => b.id) } });
		if (!res.ok) return void toast('error', res.message);
		editing = false;
		await invalidateAll();
	}
	async function unpin(id: string) {
		const res = await api(`/builds/${id}`, { method: 'PATCH', body: { featured: false } });
		if (!res.ok) return void toast('error', res.message);
		order = order.filter((b) => b.id !== id);
		await invalidateAll();
	}

	// Customise sheet.
	let customOpen = $state(false);
	let accent = $state('terracotta');
	let motif = $state('leaf');
	let shown = $state<Record<string, boolean>>({
		shipping: true,
		feedback: true,
		stack: true,
		communities: true
	});
	function openCustomise() {
		accent = p.accent;
		motif = p.motif;
		shown = Object.fromEntries(BLOCKS.map(([id]) => [id, !data.blocks.hidden.includes(id)]));
		customOpen = true;
	}
	let saving = $state(false);
	async function saveCustomise() {
		saving = true;
		const res = await api('/me/profile', {
			method: 'PATCH',
			body: {
				accent,
				motif,
				hiddenBlocks: BLOCKS.map(([id]) => id).filter((id) => !shown[id])
			}
		});
		saving = false;
		if (!res.ok) return void toast('error', res.message);
		customOpen = false;
		toast('success', 'Saved');
		await invalidateAll();
	}
	async function pinFromSheet(b: BuildCardData, on: boolean) {
		const res = await api(`/builds/${b.id}`, { method: 'PATCH', body: { featured: on } });
		if (!res.ok) toast('error', res.message);
		else await invalidateAll();
	}
	const pickable = $derived(data.builds?.items ?? data.ownBuilds ?? []);
	const featuredIds = $derived(new Set(data.featured.map((b) => b.id)));

	// Tab paging.
	let extraBuilds = $state<BuildCardData[]>([]);
	let extraPosts = $state<NonNullable<typeof data.posts>['items']>([]);
	let extraFeedback = $state<NonNullable<typeof data.feedback>['items']>([]);
	let cursor = $state<string | null>(null);
	$effect.pre(() => {
		extraBuilds = [];
		extraPosts = [];
		extraFeedback = [];
		cursor = data.builds?.nextCursor ?? data.posts?.nextCursor ?? data.feedback?.nextCursor ?? null;
	});
	let loading = $state(false);
	let moreError = $state<string | null>(null);
	async function more() {
		if (!cursor) return;
		loading = true;
		moreError = null;
		const path =
			data.tab === 'builds'
				? `/users/${p.handle}/builds?sort=${data.sort}&`
				: `/users/${p.handle}/${data.tab}?`;
		const res = await api<{ items: never[]; nextCursor: string | null }>(
			`${path}cursor=${encodeURIComponent(cursor)}`
		);
		loading = false;
		if (!res.ok) return void (moreError = res.message);
		if (data.tab === 'builds') extraBuilds = [...extraBuilds, ...res.data.items];
		else if (data.tab === 'posts') extraPosts = [...extraPosts, ...res.data.items];
		else extraFeedback = [...extraFeedback, ...res.data.items];
		cursor = res.data.nextCursor;
	}

	const tabs = $derived(
		[
			['builds', 'Builds'],
			['posts', 'Posts'],
			['career', 'Career'],
			['skills', 'Skills'],
			['feedback', 'Feedback'],
			['marks', 'Marks']
		].map(([id, label]) => ({ id: id!, label: label!, href: `${base}?tab=${id}` }))
	);
	const careerEntries = $derived(data.career?.entries ?? []);
	const publicCareer = $derived(careerEntries.filter((e) => e.visibility === 'public'));
	const skillEntries = $derived(careerEntries.filter((e) => e.kind === 'skill'));
	const earnedMarks = $derived(data.marks.filter((m) => m.earned));
	const maxMonth = $derived(Math.max(1, ...data.blocks.shipping.map((s) => s.count)));

	// JSON-LD for search engines (not for teen profiles, which are noindex).
	const jsonLd = $derived(
		JSON.stringify({
			'@context': 'https://schema.org',
			'@type': 'ProfilePage',
			mainEntity: {
				'@type': 'Person',
				name: p.name,
				alternateName: `@${p.handle}`,
				description: p.oneLiner ?? undefined,
				url: new URL(base, page.url.origin).toString(),
				sameAs: p.links.map((l) => l.url)
			}
		}).replace(/</g, '\\u003c')
	);
</script>

<svelte:head>
	<title>{p.name} (@{p.handle}) · cleed.</title>
	{#if p.oneLiner}<meta name="description" content={p.oneLiner} />{/if}
	{#if p.teen || p.suspended || p.searchHidden}
		<meta name="robots" content="noindex" />
	{:else}
		<meta property="og:title" content="{p.name} (@{p.handle})" />
		<meta name="twitter:title" content="{p.name} (@{p.handle})" />
		<meta property="og:type" content="profile" />
		{#if p.oneLiner}<meta property="og:description" content={p.oneLiner} />{/if}
		<link
			rel="alternate"
			type="application/rss+xml"
			title="{p.name} on cleed."
			href="/@{p.handle}/rss.xml"
		/>
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- escaped JSON, no user HTML -->
		{@html `<script type="application/ld+json">${jsonLd}</script>`}
	{/if}
</svelte:head>

<div class="profile accent-{p.accent}">
	<header class="head">
		<Cover accent={p.accent} motif={p.motif} />
		<div class="id">
			<div class="avatar">
				<Avatar name={p.name} src={data.avatarUrl} size={96} frame decorative />
			</div>
			<div class="who">
				<h1>{p.name}</h1>
				<p class="muted">
					@{p.handle}
					{#if p.isBuilder}<Badge kind="builder" />{/if}
					{#if p.isAdmin}<Badge kind="admin" />{/if}
					<span class="rank">{p.craftLabel}</span>
				</p>
			</div>
		</div>

		{#if p.suspended}
			<p class="notice">
				{#if p.suspendedUntil}
					This account is suspended until {istDateTime(p.suspendedUntil)}.
				{:else}
					This account is suspended.
				{/if}
			</p>
		{:else if data.blocked}
			<p class="notice">
				You blocked this person.
				<button type="button" class="link" onclick={toggleBlock}>Unblock</button>
			</p>
		{:else}
			{#if p.oneLiner}<p class="one">{p.oneLiner}</p>{/if}
			{#each p.headerPicks as h (h)}<p class="pick">{h}</p>{/each}
			<p class="facts muted">
				{#if p.city}<span>
						<MapPin size={14} strokeWidth={1.5} aria-hidden="true" />
						{p.city}
					</span>{/if}
				<span>Joined {joined}</span>
				<span>{formatCount(p.followers)} {p.followers === 1 ? 'follower' : 'followers'}</span>
				<span>{formatCount(p.following)} following</span>
			</p>
			{#if p.openTo.length}
				<p class="open">
					Open to: {p.openTo.map((o) => (o === 'work' ? 'work' : 'collabs')).join(' / ')}
				</p>
			{/if}
			{#if p.links.length}
				<ul class="links">
					{#each p.links as l (l.url)}
						<li>
							<a href={l.url} rel="me noopener nofollow ugc" target="_blank">
								{LINK_LABELS[l.kind] ?? l.kind}
							</a>
						</li>
					{/each}
				</ul>
			{/if}
			{#if p.skills.length}
				<ul class="skill-chips" aria-label="Skills">
					{#each p.skills as s (s)}<li>{s}</li>{/each}
				</ul>
			{/if}
			{#if p.bio}<p class="bio">{p.bio}</p>{/if}
		{/if}

		<div class="actions no-print">
			{#if data.own}
				<Button size="sm" href="/settings/profile">Edit profile</Button>
				<Button size="sm" variant="ghost" onclick={openCustomise}>Customise</Button>
				<Button size="sm" variant="ghost" onclick={() => window.print()}>Download PDF</Button>
			{:else if !hidden}
				{#if data.signedIn}
					<Button size="sm" variant={following ? 'secondary' : 'primary'} onclick={follow}>
						{following ? 'Following' : 'Follow'}
					</Button>
					{#if data.message}
						<Button
							size="sm"
							href={data.message.conversationId
								? `/messages/${data.message.conversationId}`
								: `/messages/new?to=${encodeURIComponent(p.handle)}`}
						>
							Message
						</Button>
					{/if}
				{:else}
					<Button size="sm" variant="primary" href="/signin?next={encodeURIComponent(base)}">
						Follow
					</Button>
				{/if}
			{/if}
			<button type="button" class="icon" aria-label="Share" onclick={() => (shareOpen = true)}>
				<Share2 size={20} strokeWidth={1.5} />
			</button>
			<Menu label="More actions" items={menu} onselect={action}>
				{#snippet trigger()}<Ellipsis size={20} strokeWidth={1.5} />{/snippet}
			</Menu>
		</div>
	</header>

	{#if !hidden}
		<div class="layout">
			<div class="main">
				{#if data.featured.length || data.own}
					<section class="featured" aria-labelledby="featured-title">
						<div class="row">
							<h2 id="featured-title">Featured builds</h2>
							{#if data.own && data.featured.length && !editing}
								<Button size="sm" variant="ghost" onclick={startEdit}>Reorder</Button>
							{/if}
						</div>
						{#if editing}
							<ol class="reorder">
								{#each order as b, i (b.id)}
									<li
										draggable="true"
										class:dragging={dragFrom === i}
										ondragstart={() => (dragFrom = i)}
										ondragover={(e) => e.preventDefault()}
										ondrop={() => {
											if (dragFrom !== null) move(dragFrom, i);
											dragFrom = null;
										}}
										ondragend={() => (dragFrom = null)}
									>
										<GripVertical size={20} strokeWidth={1.5} aria-hidden="true" />
										<span class="name">{b.name}</span>
										<button
											type="button"
											class="icon"
											aria-label="Move {b.name} up"
											disabled={i === 0}
											onclick={() => move(i, i - 1)}
										>
											<ArrowUp size={18} strokeWidth={1.5} />
										</button>
										<button
											type="button"
											class="icon"
											aria-label="Move {b.name} down"
											disabled={i === order.length - 1}
											onclick={() => move(i, i + 1)}
										>
											<ArrowDown size={18} strokeWidth={1.5} />
										</button>
										<Button size="sm" variant="ghost" onclick={() => unpin(b.id)}>Unpin</Button>
									</li>
								{/each}
							</ol>
							<div class="row">
								<Button size="sm" variant="primary" onclick={saveOrder}>Save order</Button>
								<Button size="sm" variant="ghost" onclick={() => (editing = false)}>Cancel</Button>
							</div>
						{:else if data.featured.length}
							<div class="grid">
								{#each data.featured as b (b.id)}<BuildCard build={b} />{/each}
							</div>
						{:else}
							<p class="muted">Pin up to 6 builds from their pages or from Customise.</p>
						{/if}
					</section>
				{/if}

				<div class="no-print">
					<Tabs label="Profile sections" {tabs} active={data.tab} />
				</div>

				<section class="tab no-print" aria-live="polite">
					{#if data.tab === 'builds' && data.builds}
						{#if !data.builds.items.length}
							<EmptyState
								title={data.own ? 'Show what you’ve built' : 'No builds yet'}
								text={data.own ? 'Import from GitHub or post your first build.' : undefined}
							>
								{#snippet action()}
									{#if data.own}
										<div class="row">
											<Button variant="primary" href="/new?type=build">
												Post your first build
											</Button>
											<Button href="/settings/connections">Import from GitHub</Button>
										</div>
									{/if}
								{/snippet}
							</EmptyState>
						{:else}
							<Tabs
								label="Sort builds"
								variant="segmented"
								active={data.sort}
								tabs={[
									{ id: 'score', label: 'Top', href: `${base}?tab=builds&sort=score` },
									{ id: 'newest', label: 'Newest', href: `${base}?tab=builds&sort=newest` }
								]}
							/>
							<div class="list">
								{#each [...data.builds.items, ...extraBuilds] as b (b.id)}<BuildCard
										build={b}
										variant="compact"
									/>{/each}
							</div>
							<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
						{/if}
					{:else if data.tab === 'posts' && data.posts}
						{#if !data.posts.items.length}
							<EmptyState title="No posts yet" />
						{:else}
							<ul class="plain">
								{#each [...data.posts.items, ...extraPosts] as post (post.id)}
									<li>
										{#if post.pinned}<p class="muted pin">Pinned</p>{/if}
										<a href={post.url}>{post.title ?? post.excerpt.slice(0, 80)}</a>
										<p class="muted">
											<RelativeTime at={post.createdAt} /> · {post.score} points · {post.commentCount}
											comments
										</p>
										{#if post.title && post.excerpt}<p class="ex">{post.excerpt}</p>{/if}
									</li>
								{/each}
							</ul>
							<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
						{/if}
					{:else if data.tab === 'career'}
						{#if data.career?.hidden}
							<p class="muted">{p.name} keeps their career section private.</p>
						{:else if careerEntries.filter((e) => e.kind !== 'skill').length}
							<Career entries={careerEntries.filter((e) => e.kind !== 'skill')} own={data.own} />
						{:else}
							<EmptyState
								title={data.own ? 'Add your experience and education' : 'Nothing here yet'}
								text={data.own ? 'Add entries by hand or import them from LinkedIn.' : undefined}
							>
								{#snippet action()}
									{#if data.own}<Button variant="primary" href="/settings/profile#career">
											Add to your career
										</Button>{/if}
								{/snippet}
							</EmptyState>
						{/if}
					{:else if data.tab === 'skills'}
						{#if skillEntries.length}
							<ul class="skills">
								{#each skillEntries as s (s.id)}
									<li>
										<strong>{s.title}</strong>
										<span class="muted">
											{SKILL_LEVELS.find(([v]) => v === s.details.level)?.[1] ?? ''}
											{s.details.level ? '·' : ''} Used in {s.usedInBuilds ?? 0}
											{s.usedInBuilds === 1 ? 'build' : 'builds'}
										</span>
									</li>
								{/each}
							</ul>
						{:else}
							<EmptyState title={data.own ? 'Add up to 5 skills' : 'No skills listed'}>
								{#snippet action()}
									{#if data.own}<Button href="/settings/profile#career">Add skills</Button>{/if}
								{/snippet}
							</EmptyState>
						{/if}
					{:else if data.tab === 'feedback' && data.feedback}
						{#if !data.feedback.items.length}
							<EmptyState title="No public feedback yet" />
						{:else}
							<ul class="plain">
								{#each [...data.feedback.items, ...extraFeedback] as f (f.id)}
									<li>
										<a href={f.build.url}>{f.build.name}</a>
										<p class="muted">
											{f.isFull ? 'Full review' : 'Quick feedback'} · {f.average.toFixed(1)} / 5
											{f.helpful ? '· Helpful' : ''} · <RelativeTime at={f.createdAt} />
										</p>
										{#if f.works}<p class="ex">{f.works}</p>{/if}
									</li>
								{/each}
							</ul>
							<LoadMore hasMore={!!cursor} {loading} error={moreError} onmore={more} />
						{/if}
					{:else if data.tab === 'marks'}
						<p class="muted">
							{earnedMarks.length} of {MARKS.length} Marks · Craft rank: {p.craftLabel}
						</p>
						<div class="marks">
							{#each data.marks as m (m.id)}
								<Mark
									mark={m.id}
									earned={m.earned}
									earnedAt={m.earnedAt
										? new Date(m.earnedAt).toLocaleDateString('en-IN', {
												month: 'short',
												year: 'numeric'
											})
										: undefined}
								/>
							{/each}
						</div>
					{/if}
				</section>

				{#if data.own && publicCareer.length}
					<section class="print-only" aria-hidden="true">
						<Career entries={publicCareer} print />
					</section>
				{/if}
			</div>

			<aside class="side" aria-label="About {p.name}">
				{#if !data.blocks.hidden.includes('shipping')}
					<section class="block no-print">
						<h2>Shipping record</h2>
						<ol class="stamps" aria-label="Builds shipped per month, last 12 months">
							{#each data.blocks.shipping as s (s.month)}
								<li title="{s.month}: {s.count}">
									<svg viewBox="0 0 10 24" aria-hidden="true">
										<rect class="t" width="10" height="24" rx="2" />
										{#if s.count}<rect
												class="f"
												y={24 - (s.count / maxMonth) * 24}
												width="10"
												height={(s.count / maxMonth) * 24}
												rx="2"
											/>{/if}
									</svg>
									<span class="visually-hidden">{s.month}: {s.count}</span>
								</li>
							{/each}
						</ol>
					</section>
				{/if}
				{#if !data.blocks.hidden.includes('feedback')}
					<section class="block no-print">
						<h2>Feedback record</h2>
						<p>Gave {data.blocks.feedback.given}, {data.blocks.feedback.helpful} helpful</p>
					</section>
				{/if}
				{#if !data.blocks.hidden.includes('stack') && data.blocks.stack.length}
					<section class="block">
						<h2>Stack</h2>
						<ul class="tags">
							{#each data.blocks.stack as t (t)}<li>
									<a href="/stack/{encodeURIComponent(t)}">{t}</a>
								</li>{/each}
						</ul>
					</section>
				{/if}
				{#if !data.blocks.hidden.includes('communities') && data.blocks.communities.length}
					<section class="block no-print">
						<h2>Communities</h2>
						<ul class="plain">
							{#each data.blocks.communities as c (c.slug)}<li>
									<a href="/c/{c.slug}">{c.name}</a>
								</li>{/each}
						</ul>
					</section>
				{/if}
			</aside>
		</div>
	{/if}
</div>

<ShareSheet bind:open={shareOpen} url={base} title="{p.name} on cleed." />
<ReportDialog
	bind:open={reportOpen}
	target="user"
	reasons={REPORT_REASONS.map((r) => ({ value: r.id, label: r.label }))}
	onsubmit={({ reason, note }) => sendReport(`user:${p.id}`, reason, note)}
/>

<Dialog
	bind:open={customOpen}
	title="Customise"
	variant="confirm"
	confirmLabel="Save"
	submitting={saving}
	onconfirm={saveCustomise}
>
	<div class="custom">
		<fieldset>
			<legend>Accent colour</legend>
			<div class="swatches">
				{#each ACCENTS as a (a)}
					<label class="swatch {a}">
						<input type="radio" name="accent" value={a} bind:group={accent} />
						<span class="visually-hidden">{a.replace('-', ' ')}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<fieldset>
			<legend>Cut-out motif</legend>
			<div class="motifs">
				{#each MOTIFS as m (m)}
					<label class="motif">
						<input type="radio" name="motif" value={m} bind:group={motif} />
						<span>{m.replace('-', ' ')}</span>
					</label>
				{/each}
			</div>
		</fieldset>
		<fieldset>
			<legend>Side blocks</legend>
			{#each BLOCKS as [id, label] (id)}
				<Toggle bind:checked={shown[id]}>{label}</Toggle>
			{/each}
		</fieldset>
		<fieldset>
			<legend>Featured builds (up to 6)</legend>
			{#if pickable.length}
				{#each pickable as b (b.id)}
					<Toggle checked={featuredIds.has(b.id)} onchange={(on) => pinFromSheet(b, on)}>
						{b.name}
					</Toggle>
				{/each}
			{:else}
				<p class="muted">Post a build to feature it here.</p>
			{/if}
		</fieldset>
		<button type="button" class="link" onclick={() => goto('/settings/profile')}>
			More in profile settings
		</button>
	</div>
</Dialog>

<style>
	.profile {
		container: profile / inline-size;
		display: grid;
		gap: var(--space-5);
		padding: var(--space-4) 0 var(--space-7);
		min-width: 0;
	}

	.head {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.id {
		display: flex;
		gap: var(--space-3);
		align-items: end;
		margin-top: calc(-1 * var(--space-7));
		padding-left: var(--space-3);
	}

	.avatar {
		padding: 3px;
		border-radius: var(--radius);
		background: var(--canvas);
	}

	.who {
		min-width: 0;
		padding-bottom: var(--space-1);
	}

	h1 {
		margin: 0;
		font-size: var(--text-card-title);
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

	.who .muted {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.rank {
		padding: 0 6px;
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-caption);
		line-height: 18px;
	}

	.one {
		font-size: var(--text-body);
	}

	.pick {
		color: var(--text);
		font-size: var(--text-secondary);
	}

	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-3);
	}

	.facts span {
		display: inline-flex;
		gap: var(--space-1);
		align-items: center;
	}

	.facts a {
		color: inherit;
	}

	.open {
		color: var(--text);
		font-size: var(--text-secondary);
	}

	.bio {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.notice {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		font-size: var(--text-secondary);
	}

	.links,
	.skill-chips,
	.tags,
	.plain {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.plain {
		display: grid;
		gap: var(--space-3);
	}

	.links a,
	.tags a {
		display: inline-flex;
		align-items: center;
		min-height: var(--control-sm);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		color: var(--text);
		font-size: var(--text-secondary);
		text-decoration: none;
	}

	.links a:hover,
	.tags a:hover {
		border-color: var(--muted);
	}

	.links a:active,
	.tags a:active {
		background: var(--pressed);
	}

	.skill-chips li {
		padding: 0 6px;
		border: 1px solid var(--rule);
		border-radius: var(--radius-sm);
		color: var(--muted);
		font-size: var(--text-caption);
		line-height: 20px;
	}

	.actions,
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: center;
	}

	.row {
		justify-content: space-between;
	}

	.icon {
		display: inline-grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}

	.icon:hover {
		background: var(--hover);
	}

	.icon:active {
		background: var(--pressed);
	}

	.icon:disabled {
		color: var(--muted);
		cursor: default;
	}

	.link {
		padding: 0;
		min-height: var(--tap);
		border: 0;
		background: transparent;
		color: var(--text);
		text-decoration: underline;
		text-decoration-color: var(--rule-strong);
		text-underline-offset: 3px;
		font: inherit;
		cursor: pointer;
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-5);
		min-width: 0;
	}

	.main {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		min-width: 0;
		align-content: start;
	}

	.featured {
		display: grid;
		gap: var(--space-3);
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 160px), 1fr));
		gap: var(--space-3);
	}

	.reorder {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-2);
	}

	.reorder li {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
		cursor: grab;
	}

	.reorder li.dragging {
		background: var(--pressed);
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.tab {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-3);
	}

	.list {
		display: grid;
		gap: var(--space-3);
	}

	.ex {
		color: var(--muted);
		font-size: var(--text-secondary);
		overflow-wrap: anywhere;
	}

	.skills {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	.skills li {
		display: grid;
		gap: 2px;
	}

	.marks {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: var(--space-3);
	}

	.side {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
		align-content: start;
	}

	.block {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-2);
		padding: 0 0 var(--space-4);
		border-bottom: 1px solid var(--rule);
		overflow-wrap: anywhere;
	}

	.stamps {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(12, minmax(0, 1fr));
		gap: 4px;
	}

	.stamps svg {
		display: block;
		width: 100%;
		height: 32px;
		border-radius: var(--radius-sm);
	}

	.stamps .t {
		fill: var(--raised);
	}

	.stamps .f {
		fill: var(--accent);
	}

	.accent-ochre .stamps .f {
		fill: var(--tone-ochre);
	}

	.accent-olive .stamps .f {
		fill: var(--tone-olive);
	}

	.accent-dusty-blue .stamps .f {
		fill: var(--tone-blue);
	}

	.accent-clay .stamps .f {
		fill: var(--tone-clay);
	}

	.custom {
		display: grid;
		gap: var(--space-4);
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: var(--space-2);
	}

	legend {
		margin-bottom: var(--space-2);
		font-weight: 600;
	}

	.swatches,
	.motifs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.swatch {
		width: var(--tap);
		height: var(--tap);
		border-radius: var(--radius);
		background: var(--accent);
		cursor: pointer;
		display: grid;
		place-items: center;
	}

	.swatch.ochre {
		background: var(--tone-ochre);
	}

	.swatch.olive {
		background: var(--tone-olive);
	}

	.swatch.dusty-blue {
		background: var(--tone-blue);
	}

	.swatch.clay {
		background: var(--tone-clay);
	}

	.swatch input,
	.motif input {
		position: absolute;
		opacity: 0;
		pointer-events: none;
	}

	.swatch:has(input:checked)::after {
		content: '';
		width: 12px;
		height: 12px;
		background: var(--canvas);
	}

	.swatch:has(input:focus-visible),
	.motif:has(input:focus-visible) {
		outline: 2px solid var(--text);
		outline-offset: 2px;
	}

	.motif {
		display: inline-flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		color: var(--muted);
		text-transform: capitalize;
		cursor: pointer;
	}

	.motif:has(input:checked) {
		border-color: var(--text);
		background: var(--raised);
		color: var(--text);
	}

	.print-only {
		display: none;
	}

	@media (width >= 768px) {
		h1 {
			font-size: var(--text-section);
		}
	}

	@container profile (width >= 600px) {
		.layout {
			grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		}
	}

	@media print {
		.no-print {
			display: none !important;
		}

		.print-only {
			display: block;
		}

		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
