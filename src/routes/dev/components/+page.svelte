<script lang="ts">
	import { untrack } from 'svelte';
	import { Plus, Bell } from '@lucide/svelte';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Select from '#lib/components/Select.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import RadioGroup from '#lib/components/RadioGroup.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import Tabs from '#lib/components/Tabs.svelte';
	import Avatar from '#lib/components/Avatar.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import FlairChip from '#lib/components/FlairChip.svelte';
	import VoteControl from '#lib/components/VoteControl.svelte';
	import PostCard from '#lib/components/PostCard.svelte';
	import BuildCard from '#lib/components/BuildCard.svelte';
	import NewsCard from '#lib/components/NewsCard.svelte';
	import CommunityCard from '#lib/components/CommunityCard.svelte';
	import PersonCard from '#lib/components/PersonCard.svelte';
	import FeedbackForm from '#lib/components/FeedbackForm.svelte';
	import Markdown from '#lib/components/Markdown.svelte';
	import Image from '#lib/components/Image.svelte';
	import MatureOverlay from '#lib/components/MatureOverlay.svelte';
	import MaskedWord from '#lib/components/MaskedWord.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import Toaster from '#lib/components/Toaster.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import Menu from '#lib/components/Menu.svelte';
	import Tooltip from '#lib/components/Tooltip.svelte';
	import Skeleton from '#lib/components/Skeleton.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import LoadMore from '#lib/components/LoadMore.svelte';
	import ReportDialog from '#lib/components/ReportDialog.svelte';
	import ShareSheet from '#lib/components/ShareSheet.svelte';
	import Mark from '#lib/components/Mark.svelte';
	import CountdownChip from '#lib/components/CountdownChip.svelte';
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import Banner from '#lib/components/Banner.svelte';
	import ThemeSwitch from '#lib/components/ThemeSwitch.svelte';
	import SuspendedPage from '#lib/components/SuspendedPage.svelte';
	import Illustration, { type IllustrationName } from '#lib/components/Illustration.svelte';
	import { BADGES, FLAIRS, MARKS, type BadgeKind } from '#lib/shared/catalog.ts';
	import type { PostCardData } from '#lib/shared/view-types.ts';

	let { data } = $props();
	let theme = $state(untrack(() => data.theme));

	const NOW = Date.now();
	const H = 3_600_000;
	// 1×1 data-URL placeholder stands in for a ThumbHash render.
	const PH =
		'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 9%22%3E%3Crect width=%2216%22 height=%229%22 fill=%22%237C8455%22/%3E%3C/svg%3E';
	const IMG = '/icon-512.png';

	let text = $state('');
	let filled = $state('Monsoon Alerts CLI');
	let bio = $state('Rain warnings for Kerala districts in your terminal.');
	let sel = $state('wip');
	let cb1 = $state(false);
	let cb2 = $state(true);
	let radio = $state('dark');
	let tg1 = $state(false);
	let tg2 = $state(true);
	let tags = $state(['Rust', 'SvelteKit']);
	let fullTags = $state([
		'Rust',
		'Go',
		'Svelte',
		'D1',
		'Workers',
		'Hono',
		'SQLite',
		'Python',
		'Figma',
		'Kotlin'
	]);
	let pageTab = $state('latest');
	let seg = $state('week');
	let selectedFlairs = $state<string[]>(['devlog']);
	let vote = $state<-1 | 0 | 1>(0);
	let score = $state(42);
	let dlgInfo = $state(false);
	let dlgConfirm = $state(false);
	let dlgDanger = $state(false);
	let dlgForm = $state(false);
	let dangerSubmitting = $state(false);
	let dangerError = $state<string | null>(null);
	let report = $state(false);
	let share = $state(false);
	let lmLoading = $state(false);
	let lmMore = $state(true);
	let joined = $state(false);
	let following = $state(true);

	const author = { handle: 'asha_r', name: 'Asha R.', badges: ['builder'] as BadgeKind[] };
	const basePost: PostCardData = {
		id: 'p1',
		url: '/p/p1/monsoon-alerts-cli',
		kind: 'micro',
		flair: 'show_and_tell',
		title: 'Monsoon Alerts CLI',
		excerpt:
			'Rain warnings for Kerala districts in your terminal. Built over two weekends with Rust and the IMD feed.',
		author,
		community: { slug: 'kerala-builders', name: 'Kerala Builders' },
		createdAt: NOW - 2 * H,
		score: 42,
		commentCount: 12,
		feedbackCount: 8,
		status: 'live'
	};
	const posts: { label: string; post: PostCardData }[] = [
		{ label: 'Normal (community post, build)', post: basePost },
		{
			label: 'Devlog, pinned, own post',
			post: {
				...basePost,
				id: 'p2',
				kind: 'devlog',
				flair: 'devlog',
				title: 'Week 6: rewrote the Malayalam keyboard engine',
				pinned: true,
				isOwn: true,
				community: null,
				feedbackCount: null,
				editedAt: NOW - H
			}
		},
		{
			label: 'Micro-post, new here, AI-assisted',
			post: {
				...basePost,
				id: 'p3',
				kind: 'micro',
				flair: 'design',
				title: null,
				excerpt:
					'Designed a quiet offline study-dial for late-night exam prep. No streaks, just a warm clay hourglass that resets at dawn.',
				newHere: true,
				aiAssisted: true,
				author: { handle: 'rohan', name: 'Rohan M.' },
				community: null,
				feedbackCount: null,
				score: 24,
				commentCount: 6
			}
		},
		{
			label: 'News share',
			post: {
				...basePost,
				id: 'p4',
				kind: 'news_share',
				flair: 'news',
				title: 'How small student teams maintain open-source CLIs without burning out',
				excerpt: '',
				news: {
					source: 'GitHub Blog',
					brief:
						'Recommends scoped issue templates, monthly release trains, and rotating campus maintainers.'
				},
				community: null,
				feedbackCount: null,
				author: { handle: 'priya', name: 'Priya S.' },
				score: 19,
				commentCount: 14
			}
		},
		{
			label: 'Ask post (downvote needs a reason)',
			post: {
				...basePost,
				id: 'p5',
				flair: 'ask',
				title: 'How do you get your first 10 users as a student?',
				feedbackCount: null,
				community: null
			}
		},
		{
			label: 'Mature, blurred (adult opted in)',
			post: {
				...basePost,
				id: 'p6',
				mature: true,
				image: { src: IMG, alt: 'App icon', width: 512, height: 512, placeholder: PH }
			}
		},
		{ label: 'Held (author only)', post: { ...basePost, id: 'p7', status: 'held', isOwn: true } },
		{
			label: 'Removed by mods',
			post: { ...basePost, id: 'p8', status: 'removed', removedReason: 'spam' }
		},
		{ label: 'Deleted by author', post: { ...basePost, id: 'p9', status: 'deleted' } }
	];

	const md = `<h2>What I built</h2><p>A tiny CLI that reads the <a href="https://mausam.imd.gov.in">IMD</a> feed. Some <code>inline code</code> and a <span class="masked">f***</span> masked word.</p><ul><li>Rust + reqwest</li><li>Runs on a Raspberry Pi</li></ul><ol><li>Fetch</li><li>Parse</li></ol><blockquote><p>Ship small, ship often.</p></blockquote><table><thead><tr><th>District</th><th>Alert</th></tr></thead><tbody><tr><td>Ernakulam</td><td>Orange</td></tr><tr><td>Idukki</td><td>Red</td></tr></tbody></table><pre><code><span class="tok-kw">fn</span> <span class="tok-fn">main</span>() {\n    <span class="tok-kw">let</span> n = <span class="tok-num">42</span>;\n    println!(<span class="tok-str">"alerts: {}"</span>, n); <span class="tok-com">// done</span>\n}</code></pre><pre><code>${Array.from({ length: 40 }, (_, i) => `line ${i + 1}`).join('\n')}</code></pre><a class="embed" href="https://github.com/qxmcu/cleed" rel="noopener nofollow ugc">github.com/qxmcu/cleed: open-source code for Cleed</a>`;

	const ILLUSTRATIONS: IllustrationName[] = [
		'hero',
		'import',
		'post',
		'feedback',
		'empty-feed',
		'empty-builds',
		'empty-notifications',
		'no-results',
		'not-found',
		'server-error',
		'rate-limited',
		'welcome',
		'teen-waiting',
		'suspended',
		'ship-friday',
		'glass-box'
	];
	const REPORT_REASONS = [
		{ value: 'spam', label: 'Spam or scam' },
		{ value: 'attack', label: 'Attacks a person' },
		{ value: 'other', label: 'Something else' }
	];
</script>

<svelte:head>
	<title>Components · cleed. (dev)</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<main class="gallery">
	<header class="top">
		<h1>Components</h1>
		<p>
			Dev only. Every component with every state from the spec's component table. Switch themes to
			check both.
		</p>
		<ThemeSwitch bind:theme />
	</header>

	<section aria-labelledby="h-button">
		<h2 id="h-button">Button</h2>
		<div class="row">
			<Button variant="primary">Post build</Button>
			<Button>Secondary</Button>
			<Button variant="ghost">Ghost</Button>
			<Button variant="danger">Delete post</Button>
			<Button variant="primary" loading>Posting</Button>
			<Button disabled>Disabled</Button>
			<Button size="sm">
				{#snippet icon()}<Plus size={16} strokeWidth={1.5} />{/snippet}Small with icon
			</Button>
			<Button href="/dev/components">Link button</Button>
		</div>
	</section>

	<section aria-labelledby="h-text">
		<h2 id="h-text">Text input / textarea</h2>
		<div class="grid">
			<TextField label="Empty" placeholder="What did you ship today?" bind:value={text} />
			<TextField label="Filled" bind:value={filled} />
			<TextField
				label="Search"
				kind="search"
				placeholder="Search builds, devlogs, builders"
				hideLabel
			/>
			<TextField
				label="Multi-line with counter"
				kind="multiline"
				maxlength={120}
				bind:value={bio}
			/>
			<TextField label="Error" value="ab" error="Handles are 3–20 characters." />
			<TextField label="Disabled" value="Can't change this" disabled />
			<TextField label="Read-only" value="asha_r" readonly />
		</div>
	</section>

	<section aria-labelledby="h-select">
		<h2 id="h-select">Select, checkbox, radio, toggle</h2>
		<div class="grid">
			<Select
				label="Status"
				bind:value={sel}
				options={[
					{ value: 'idea', label: 'Idea' },
					{ value: 'wip', label: 'WIP' },
					{ value: 'launched', label: 'Launched' }
				]}
			/>
			<Select
				label="Select error"
				value=""
				error="Pick a status."
				options={[
					{ value: '', label: 'Choose' },
					{ value: 'wip', label: 'WIP' }
				]}
			/>
			<Select
				label="Select disabled"
				value="a"
				disabled
				options={[{ value: 'a', label: 'Locked' }]}
			/>
			<div>
				<Checkbox bind:checked={cb1}>Unticked by default</Checkbox>
				<Checkbox bind:checked={cb2}>Checked</Checkbox>
				<Checkbox disabled>Disabled</Checkbox>
				<Checkbox error="You need to accept the Terms to continue.">
					I agree to the Terms (v1) and Privacy Policy (v1)
				</Checkbox>
			</div>
			<RadioGroup
				legend="Theme"
				name="r-theme"
				bind:value={radio}
				options={[
					{ value: 'dark', label: 'Dark' },
					{ value: 'paper', label: 'Paper' },
					{ value: 'system', label: 'System', disabled: true }
				]}
			/>
			<RadioGroup
				legend="Radio error"
				name="r-err"
				options={[
					{ value: 'y', label: 'Yes' },
					{ value: 'n', label: 'No' }
				]}
				error="Pick one."
				inline
			/>
			<div>
				<Toggle bind:checked={tg1} description="Shown behind a blur until you tap.">
					Show Mature posts
				</Toggle>
				<Toggle bind:checked={tg2}>Mask swear words</Toggle>
				<Toggle disabled checked>Disabled (on for your account)</Toggle>
				<Toggle error="Couldn't save. Try again.">Error</Toggle>
			</div>
		</div>
	</section>

	<section aria-labelledby="h-tags">
		<h2 id="h-tags">Tag input</h2>
		<div class="grid">
			<TagInput
				label="Stack (type “sv”, “ru” for suggestions; “@@” is invalid)"
				bind:tags
				suggestions={['Svelte', 'SvelteKit', 'Rust', 'Ruby', 'Go', 'TypeScript', 'Tailwind']}
			/>
			<TagInput label="Max reached" bind:tags={fullTags} />
		</div>
	</section>

	<section aria-labelledby="h-tabs">
		<h2 id="h-tabs">Tabs</h2>
		<Tabs
			label="Feed"
			bind:active={pageTab}
			tabs={[
				{ id: 'following', label: 'Following' },
				{ id: 'latest', label: 'Latest' },
				{ id: 'top', label: 'Top' },
				{ id: 'discussions', label: 'Discussions', count: 4 },
				{ id: 'ship', label: 'Ship Friday' }
			]}
		/>
		<div class="row">
			<Tabs
				label="Period"
				variant="segmented"
				bind:active={seg}
				tabs={[
					{ id: 'today', label: 'Today' },
					{ id: 'week', label: 'Week' },
					{ id: 'month', label: 'Month' },
					{ id: 'all', label: 'All' }
				]}
			/>
		</div>
	</section>

	<section aria-labelledby="h-avatar">
		<h2 id="h-avatar">Avatar</h2>
		<div class="row center">
			<Avatar name="Asha R" size={24} />
			<Avatar name="Meera K" size={32} />
			<Avatar name="Nikhil P" size={48} />
			<Avatar name="Devika N" size={96} frame />
			<Avatar name="Image" src={IMG} size={48} />
			<Avatar name="Broken image" src="/missing.png" size={48} />
		</div>
	</section>

	<section aria-labelledby="h-badges">
		<h2 id="h-badges">Badges (hover or focus for the tooltip)</h2>
		<div class="row">
			{#each Object.keys(BADGES) as k (k)}<Badge kind={k as BadgeKind} />{/each}
		</div>
	</section>

	<section aria-labelledby="h-flair">
		<h2 id="h-flair">Flair chip</h2>
		<div class="row">
			{#each FLAIRS as f (f.id)}
				<FlairChip
					flair={f.id}
					selectable
					selected={selectedFlairs.includes(f.id)}
					onclick={() =>
						(selectedFlairs = selectedFlairs.includes(f.id)
							? selectedFlairs.filter((x) => x !== f.id)
							: [...selectedFlairs, f.id])}
				/>
			{/each}
			<FlairChip flair="ask" selectable disabled />
		</div>
		<div class="row">
			{#each FLAIRS as f (f.id)}<FlairChip flair={f.id} />{/each}
		</div>
	</section>

	<section aria-labelledby="h-vote">
		<h2 id="h-vote">Vote control</h2>
		<div class="row">
			<figure>
				<VoteControl
					{score}
					{vote}
					onvote={(v) => {
						score += v - vote;
						vote = v;
					}}
				/>
				<figcaption>Interactive</figcaption>
			</figure>
			<figure>
				<VoteControl score={43} vote={1} />
				<figcaption>Upvoted</figcaption>
			</figure>
			<figure>
				<VoteControl score={41} vote={-1} />
				<figcaption>Downvoted</figcaption>
			</figure>
			<figure>
				<VoteControl score={42} downvoteBlocked="You've used this week's downvotes." />
				<figcaption>Downvote limit</figcaption>
			</figure>
			<figure>
				<VoteControl score={42} own />
				<figcaption>Own post</figcaption>
			</figure>
			<figure>
				<VoteControl score={42} signedIn={false} />
				<figcaption>Signed out</figcaption>
			</figure>
			<figure>
				<VoteControl score={42} needsReason />
				<figcaption>Ask (reason)</figcaption>
			</figure>
			<figure>
				<VoteControl score={42} upOnly orientation="horizontal" />
				<figcaption>Upvote-only</figcaption>
			</figure>
		</div>
	</section>

	<section aria-labelledby="h-post">
		<h2 id="h-post">Post card</h2>
		<div class="stack">
			{#each posts as p (p.post.id)}
				<p class="label">{p.label}</p>
				<PostCard
					post={p.post}
					onaction={(a) =>
						a === 'report'
							? (report = true)
							: a === 'share'
								? (share = true)
								: toast('info', `Action: ${a}`)}
				/>
			{/each}
		</div>
	</section>

	<section aria-labelledby="h-build">
		<h2 id="h-build">Build card</h2>
		<div class="grid">
			<BuildCard
				build={{
					id: 'b1',
					url: '/b/b1/monsoon',
					name: 'Monsoon Alerts CLI',
					oneLiner: 'Rain warnings for Kerala districts in your terminal.',
					status: 'launched',
					cover: {
						src: IMG,
						alt: 'Monsoon Alerts CLI cover',
						width: 512,
						height: 512,
						placeholder: PH
					},
					builder: author,
					stack: ['Rust', 'OpenWeather'],
					score: 42,
					feedbackCount: 8
				}}
			/>
			<BuildCard
				build={{
					id: 'b2',
					url: '/b/b2/ledger',
					name: 'Campus Mess Ledger',
					oneLiner: 'Split-bill ledger for hostel wings.',
					status: 'wip',
					cover: null,
					builder: { handle: 'nikhil', name: 'Nikhil P.' },
					stack: ['SvelteKit', 'D1'],
					score: 12,
					feedbackCount: 1
				}}
			/>
			<div class="stack">
				<BuildCard
					variant="compact"
					rank={1}
					build={{
						id: 'b3',
						url: '/b/b3/x',
						name: 'Kochi Bus GTFS',
						oneLiner: 'Live bus times for Kochi.',
						status: 'launched',
						builder: { handle: 'devika', name: 'Devika N.' },
						stack: ['Go'],
						score: 35,
						feedbackCount: 4
					}}
				/>
				<BuildCard
					variant="compact"
					rank={2}
					build={{
						id: 'b4',
						url: '/b/b4/x',
						name: 'Sanskrit Sandhi Tutor',
						oneLiner: 'Interactive compound word parser.',
						status: 'idea',
						builder: { handle: 'arjun', name: 'Arjun V.' },
						stack: ['TypeScript'],
						score: 28,
						feedbackCount: 2
					}}
				/>
			</div>
		</div>
	</section>

	<section aria-labelledby="h-news">
		<h2 id="h-news">News card</h2>
		<div class="grid">
			<NewsCard
				item={{
					id: 'n1',
					url: '/news/n1/x',
					sourceUrl: 'https://example.org',
					tier: 'A',
					source: 'Simon Willison',
					title: 'Small quantised models on 8 GB college laptops',
					excerpt: 'Notes from running a 3B model locally, with numbers.',
					topics: ['AI', 'Local models'],
					publishedAt: NOW - 5 * H,
					discussionCount: 18,
					whyInterest: 'AI Workflow'
				}}
			/>
			<NewsCard
				item={{
					id: 'n2',
					url: '/news/n2/x',
					sourceUrl: 'https://example.org',
					tier: 'B',
					source: 'AI4Bharat',
					title: 'Indic voice transcription benchmarks v2',
					brief: 'New benchmark across 22 languages; Malayalam and Odia improved most.',
					topics: ['Speech'],
					publishedAt: NOW - 30 * H,
					discussionCount: 27,
					read: true,
					bookmarked: true
				}}
			/>
		</div>
	</section>

	<section aria-labelledby="h-cards">
		<h2 id="h-cards">Community card, person card</h2>
		<div class="grid">
			<CommunityCard
				community={{
					slug: 'kerala-builders',
					name: 'Kerala Builders',
					oneLiner: 'Builders from Kerala, in Malayalam or English.',
					memberCount: 1400,
					postsThisWeek: 36,
					joined,
					banner: { color: 'olive' }
				}}
				ontoggle={() => (joined = !joined)}
			/>
			<CommunityCard
				community={{
					slug: 'cli',
					name: 'CLI & Systems',
					oneLiner: 'Terminals, compilers and tiny tools.',
					memberCount: 890,
					postsThisWeek: 12,
					joined: false,
					banner: { color: 'terracotta' }
				}}
				signedIn={false}
			/>
			<PersonCard
				person={{
					handle: 'meera',
					name: 'Meera K.',
					badges: ['builder'],
					bio: 'Indic typography and keyboards.',
					city: 'Kochi',
					builds: 6,
					following
				}}
				ontoggle={() => (following = !following)}
			/>
			<PersonCard
				person={{
					handle: 'nikhil',
					name: 'Nikhil P.',
					city: 'Trichy',
					builds: 2,
					following: false
				}}
			/>
		</div>
	</section>

	<section aria-labelledby="h-feedback">
		<h2 id="h-feedback">Feedback form</h2>
		<div class="grid">
			<div class="panel">
				<FeedbackForm onsubmit={() => new Promise((r) => setTimeout(r, 800))} />
			</div>
			<div class="panel">
				<FeedbackForm
					existing
					initial={{
						mode: 'full',
						idea: 4,
						design: 3,
						execution: 4,
						usefulness: 5,
						wouldUse: 'yes',
						works: 'Too short',
						change: ''
					}}
					onsubmit={() => Promise.reject(new Error('demo'))}
				/>
			</div>
		</div>
	</section>

	<section aria-labelledby="h-md">
		<h2 id="h-md">Markdown renderer (stored, sanitised HTML)</h2>
		<Markdown html={md} />
	</section>

	<section aria-labelledby="h-image">
		<h2 id="h-image">Image</h2>
		<div class="grid">
			<Image src={IMG} alt="Cleed icon, inline" width={512} height={512} placeholder={PH} />
			<Image
				src={IMG}
				alt="Cover image, AI-generated"
				width={512}
				height={512}
				placeholder={PH}
				variant="cover"
				aiGenerated
			/>
			<Image
				src="/does-not-exist.webp"
				alt="Image that fails"
				width={640}
				height={360}
				placeholder={PH}
			/>
		</div>
	</section>

	<section aria-labelledby="h-mature">
		<h2 id="h-mature">Mature overlay and masked word</h2>
		<div class="grid">
			<MatureOverlay mode="blurred">
				<p class="panel">Mature content behind a blur.</p>
			</MatureOverlay>
			<MatureOverlay mode="hidden"><p>Never shown.</p></MatureOverlay>
			<p>
				Masked: <MaskedWord masked="f***" /> · tap to reveal (adult, masking off): <MaskedWord
					masked="f***"
					word="frak"
					canReveal
				/>
			</p>
		</div>
	</section>

	<section aria-labelledby="h-dialog">
		<h2 id="h-dialog">Dialog / bottom sheet, toast, menu, tooltip</h2>
		<div class="row">
			<Button onclick={() => (dlgInfo = true)}>Info dialog</Button>
			<Button onclick={() => (dlgConfirm = true)}>Confirm dialog</Button>
			<Button onclick={() => (dlgDanger = true)}>Danger dialog</Button>
			<Button onclick={() => (dlgForm = true)}>Form dialog</Button>
			<Button onclick={() => (report = true)}>Report dialog</Button>
			<Button onclick={() => (share = true)}>Share sheet</Button>
		</div>
		<div class="row">
			<Button onclick={() => toast('success', 'Build posted.')}>Success toast</Button>
			<Button
				onclick={() =>
					toast('error', 'That image is over 200 KB after compression. Try a smaller one.')}
			>
				Error toast
			</Button>
			<Button onclick={() => toast('info', 'Draft saved on this device.')}>Info toast</Button>
			<Button onclick={() => toast('undo', 'Post hidden.', () => toast('info', 'Post is back.'))}>
				Undo toast
			</Button>
		</div>
		<div class="row center">
			<Menu
				label="Open menu"
				items={[
					{ id: 'copy', label: 'Copy link' },
					{ id: 'mute', label: 'Mute author' },
					{ id: 'off', label: 'Disabled item', disabled: true },
					{ id: 'report', label: 'Report', danger: true, separatorBefore: true }
				]}
				align="start"
				onselect={(id) => toast('info', `Menu: ${id}`)}
			>
				{#snippet trigger()}Menu{/snippet}
			</Menu>
			<Tooltip text="Tooltips show on hover and keyboard focus.">
				<Button size="sm">
					{#snippet icon()}<Bell size={16} strokeWidth={1.5} />{/snippet}Hover me
				</Button>
			</Tooltip>
		</div>
	</section>

	<section aria-labelledby="h-loading">
		<h2 id="h-loading">Skeleton, empty state, load more</h2>
		<div class="grid">
			<Skeleton variant="card" />
			<div class="stack"><Skeleton variant="row" /><Skeleton variant="row" /></div>
			<Skeleton variant="profile" />
		</div>
		<EmptyState
			illustration="empty-feed"
			title="Nothing here yet"
			text="Follow a few builders and their posts land here."
		>
			{#snippet action()}<Button>Find people</Button>{/snippet}
		</EmptyState>
		<div class="grid">
			<LoadMore
				hasMore={lmMore}
				loading={lmLoading}
				onmore={() => {
					lmLoading = true;
					setTimeout(() => {
						lmLoading = false;
						lmMore = false;
					}, 800);
				}}
			/>
			<LoadMore hasMore={false} onmore={() => {}} />
			<LoadMore hasMore error="Couldn't load more. Check your connection." onmore={() => {}} />
		</div>
	</section>

	<section aria-labelledby="h-marks">
		<h2 id="h-marks">Marks</h2>
		<div class="row">
			{#each MARKS as m, i (m.id)}<Mark
					mark={m.id}
					earned={i % 3 !== 2}
					earnedAt={i % 3 !== 2 ? 'Mar 2026' : undefined}
				/>{/each}
		</div>
	</section>

	<section aria-labelledby="h-misc">
		<h2 id="h-misc">Countdown chip, progress bar</h2>
		<div class="row center">
			<CountdownChip until={NOW + 29 * 60_000} label="Self-promo cooldown" />
			<CountdownChip until={NOW - 1000} label="Cool-off" doneLabel="You can post again" />
		</div>
		<div class="grid"><ProgressBar step={1} /><ProgressBar step={3} /><ProgressBar step={5} /></div>
	</section>

	<section aria-labelledby="h-banner">
		<h2 id="h-banner">Banners (priority order)</h2>
		<div class="stack">
			<Banner kind="restricted">
				<p>Your account is read-only until <strong>14 Dec, 18:00</strong>.</p>
				{#snippet actions()}<Button size="sm" href="/appeals">Appeal</Button>{/snippet}
			</Banner>
			<Banner kind="teen_pending">
				<p>Waiting for your parent or guardian to approve. You can read everything.</p>
				{#snippet actions()}<Button size="sm">Resend email</Button>{/snippet}
			</Banner>
			<Banner kind="busy"><p>Cleed is very busy; posting may be slow.</p></Banner>
			<Banner kind="terms" ondismiss={() => toast('info', 'Dismissed')}>
				<p>Terms updated. <a href="/legal/changes">See what changed</a>.</p>
			</Banner>
			<Banner kind="notifications" ondismiss={() => toast('info', 'Dismissed')}>
				<p>Want to know when someone gives feedback?</p>
				{#snippet actions()}<Button size="sm">Turn on notifications</Button>{/snippet}
			</Banner>
		</div>
	</section>

	<section aria-labelledby="h-system">
		<h2 id="h-system">System pages</h2>
		<p class="label">
			Each runs through the real error path: <a href="/dev/error/404">404</a> ·
			<a href="/dev/error/401">401</a> · <a href="/dev/error/403">403</a> ·
			<a href="/dev/error/429">429</a> · <a href="/dev/error/crash">500</a> ·
			<a href="/dev/error/daily_limit">daily limit</a> ·
			<a href="/dev/error/maintenance">maintenance</a>. The offline bar shows when the browser goes
			offline (DevTools → Network → Offline).
		</p>
		<div class="panel">
			<SuspendedPage
				kind="suspended"
				reason="Spam"
				since="12 Dec 2026"
				until="19 Dec 2026"
				appealHref="/appeal/demo"
				exportHref="/settings/data"
			/>
		</div>
		<div class="row"><Button needsNetwork>Post build (needs network)</Button></div>
	</section>

	<section aria-labelledby="h-ill">
		<h2 id="h-ill">Illustrations (16 placeholders)</h2>
		<div class="ills">
			{#each ILLUSTRATIONS as n (n)}<figure>
					<Illustration name={n} size="sm" />
					<figcaption>{n}</figcaption>
				</figure>{/each}
		</div>
	</section>
</main>

<Dialog bind:open={dlgInfo} title="What's a Builder badge?">
	<p>
		It shows there's real work behind the account. Verify with a repo, a live link or a portfolio.
	</p>
</Dialog>
<Dialog
	bind:open={dlgConfirm}
	title="Request feedback?"
	variant="confirm"
	confirmLabel="Request feedback"
	onconfirm={() => {
		dlgConfirm = false;
		toast('success', 'Added to the feedback queue.');
	}}
>
	<p>Your build joins the feedback queue.</p>
</Dialog>
<Dialog
	bind:open={dlgDanger}
	title="Delete this post?"
	variant="danger"
	confirmLabel="Delete post"
	submitting={dangerSubmitting}
	error={dangerError}
	onconfirm={() => {
		dangerSubmitting = true;
		setTimeout(() => {
			dangerSubmitting = false;
			dangerError = 'Couldn’t delete. Try again.';
		}, 800);
	}}
	onclose={() => (dangerError = null)}
>
	<p>Comments stay readable under a "Deleted by author" stub.</p>
</Dialog>
<Dialog bind:open={dlgForm} title="Give feedback" variant="form">
	<FeedbackForm onsubmit={() => new Promise((r) => setTimeout(r, 800))} />
</Dialog>
<ReportDialog
	bind:open={report}
	target="post"
	reasons={REPORT_REASONS}
	onsubmit={() => new Promise((r) => setTimeout(r, 600))}
/>
<ShareSheet
	bind:open={share}
	url="https://cleed.qxmcu.workers.dev/p/p1/monsoon-alerts-cli"
	title="Monsoon Alerts CLI"
/>
<Toaster />

<style>
	.gallery {
		display: grid;
		gap: var(--space-7);
		max-width: 1100px;
		margin: 0 auto;
		padding: var(--space-5) var(--space-4) var(--space-8);
	}

	.top {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
	}

	h1 {
		margin: 0;
		font-size: var(--text-page-title);
	}

	.top p {
		margin: 0;
		color: var(--muted);
	}

	section {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		margin: 0;
		padding-bottom: var(--space-2);
		border-bottom: 1px solid var(--rule);
		font-size: var(--text-section);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
	}

	.center {
		align-items: center;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
		gap: var(--space-4);
		align-items: start;
	}

	.stack {
		display: grid;
		gap: var(--space-3);
	}

	.label,
	figcaption {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	figure {
		display: grid;
		justify-items: center;
		gap: var(--space-1);
		margin: 0;
	}

	.panel {
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.ills {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: var(--space-4);
	}
</style>
