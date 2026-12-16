<!--
  Editor for /new and /edit/:id (build-spec › Editor): type switcher, build form, title, body
  with Write/Preview (side by side from 1200 px), images (only while uploads are on), link,
  flair, community, tags, Mature. Autosaves to localStorage every 3 s with a restore prompt;
  Ctrl/Cmd+Enter posts. The server runs every check again (cooldown, links, repeats, flair).
-->
<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import Tabs from '../Tabs.svelte';
	import TextField from '../TextField.svelte';
	import Select from '../Select.svelte';
	import Toggle from '../Toggle.svelte';
	import Checkbox from '../Checkbox.svelte';
	import TagInput from '../TagInput.svelte';
	import FlairChip from '../FlairChip.svelte';
	import CommunityFlairPicker from '../community/CommunityFlairPicker.svelte';
	import Button from '../Button.svelte';
	import QuoteEmbed from '../QuoteEmbed.svelte';
	import Markdown from '../Markdown.svelte';
	import RelativeTime from '../RelativeTime.svelte';
	import ContentAckDialog from '../ContentAckDialog.svelte';
	import HumanCheck from '../HumanCheck.svelte';
	import ImageUploader, { type UploadedImage } from './ImageUploader.svelte';
	import { toast } from '../toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import { FLAIRS, type Flair } from '#lib/shared/catalog.ts';
	import {
		BODY_MAX,
		BUILD_NAME_MAX,
		MAX_IMAGES,
		MAX_STACK,
		MICRO_MAX,
		ONE_LINER_MAX,
		TITLE_MAX,
		type PostType
	} from '#lib/shared/post-rules.ts';
	import type { loadEditor, EditorDraft } from '#lib/server/editor.ts';

	type Data = Awaited<ReturnType<typeof loadEditor>>;
	let { data }: { data: Data } = $props();

	const AUTOSAVE_MS = 3000;
	const storageKey = untrack(() =>
		data.editId ? `cleed:draft:edit:${data.editId}` : 'cleed:draft:new'
	);

	const withLinkSlots = (draft: EditorDraft): EditorDraft => ({
		...draft,
		build: {
			...draft.build,
			links: { live: '', repo: '', store: '', other: '', ...draft.build.links }
		}
	});
	let d = $state<EditorDraft>(untrack(() => withLinkSlots(structuredClone(data.draft))));
	// Editing starts from the images and cover already on the post, so saving keeps them.
	let images = $state<UploadedImage[]>(
		untrack(() => (data.draft.images ?? []).map(({ url, ...i }) => ({ ...i, preview: url })))
	);
	let cover = $state<UploadedImage[]>(
		untrack(() =>
			data.draft.cover
				? [
						{
							key: data.draft.cover.key,
							alt: data.draft.build.name || 'Build cover',
							ai: false,
							preview: data.draft.cover.url
						}
					]
				: []
		)
	);
	let hubs = $state(untrack(() => data.hubs));
	let newHub = $state('');
	let hubBusy = $state(false);
	let hubError = $state<string | null>(null);
	type Preview = { title: string | null; description: string | null; site: string | null };
	let linkPreview = $state<Preview | null>(null);
	let previewing = $state(false);
	let mode = $state<'write' | 'preview'>('write');
	let previewHtml = $state('');
	let previewError = $state<string | null>(null);
	let saved = $state<number | null>(null);
	let restore = $state<{ at: number; draft: EditorDraft } | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let fieldErrors = $state<Record<string, string>>({});
	let ackOpen = $state(false);
	let human: HumanCheck | undefined = $state();
	let contentAck = false;
	let suggestedMature = $state('');
	let checkedMature = '';
	const draftText = () =>
		[d.title, d.body, d.type === 'build' ? d.build.oneLiner : ''].filter(Boolean).join('\n');

	const TYPES = $derived(
		[
			{ id: 'post', label: 'Post' },
			{ id: 'discussion', label: 'Discussion' },
			{ id: 'devlog', label: 'Devlog' },
			...(data.buildMode !== 'no' ? [{ id: 'build', label: 'Build' }] : [])
		].filter((t) => !data.editId || t.id === d.type)
	);
	const STATUSES = [
		{ value: 'idea', label: 'Idea' },
		{ value: 'wip', label: 'WIP' },
		{ value: 'launched', label: 'Launched' }
	];
	const LINKS = [
		{ id: 'live', label: 'Live link' },
		{ id: 'repo', label: 'Repo link' },
		{ id: 'store', label: 'Store link' },
		{ id: 'other', label: 'Other link' }
	] as const;
	const FEEDBACK = [
		{ value: '', label: 'No feedback mode' },
		{ value: 'roast_my_build', label: 'Roast My Build' },
		{ value: 'feedback_welcome', label: 'Feedback Welcome' },
		{ value: 'just_sharing', label: 'Just Sharing' }
	];
	const communityOptions = $derived([
		{ value: '', label: 'Main feed only' },
		...data.communities.map((c) => ({ value: c.id, label: c.name }))
	]);

	const max = $derived(d.type === 'post' ? MICRO_MAX : BODY_MAX);
	const length = $derived([...d.body].length);
	const needsTitle = $derived(d.type === 'discussion' || d.type === 'devlog');

	function setType(t: string) {
		const type = t as PostType;
		if (type === d.type) return;
		d.type = type;
		if (type === 'build') d.flair = 'show_and_tell';
		else if (type === 'discussion') d.flair = 'discussion';
		else if (type === 'devlog') d.flair = 'devlog';
	}

	// Autosave: every 3 s when something changed; a restore prompt offers the saved copy.
	onMount(() => {
		try {
			const raw = localStorage.getItem(storageKey);
			if (raw) {
				const stored = JSON.parse(raw) as { at: number; draft: EditorDraft };
				if (JSON.stringify(stored.draft) !== JSON.stringify(d)) restore = stored;
			}
		} catch {
			localStorage.removeItem(storageKey);
		}
		let last = JSON.stringify(d);
		const timer = setInterval(() => {
			const now = JSON.stringify(d);
			if (now === last || restore) return;
			last = now;
			try {
				localStorage.setItem(storageKey, JSON.stringify({ at: Date.now(), draft: d }));
				saved = Date.now();
			} catch {
				/* storage full or blocked: the editor keeps working without autosave */
			}
		}, AUTOSAVE_MS);
		return () => clearInterval(timer);
	});

	function restoreDraft(yes: boolean) {
		if (yes && restore) d = withLinkSlots(restore.draft);
		if (!yes) localStorage.removeItem(storageKey);
		restore = null;
	}

	// Preview with the server's renderer. Desktop shows it live beside the editor.
	let wide = $state(false);
	onMount(() => {
		const mq = matchMedia('(width >= 1200px)');
		wide = mq.matches;
		const on = (e: MediaQueryListEvent) => (wide = e.matches);
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	let previewTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const body = d.body;
		if (!wide && mode !== 'preview') return;
		clearTimeout(previewTimer);
		previewTimer = setTimeout(async () => {
			if (!body.trim()) return void (previewHtml = '');
			const res = await api<{ html: string }>('/markdown/preview', { body: { body } });
			if (res.ok) {
				previewHtml = res.data.html;
				previewError = null;
			} else previewError = res.message;
		}, 500);
		return () => clearTimeout(previewTimer);
	});

	function payload(turnstileToken: string | null) {
		return {
			turnstileToken,
			type: d.type,
			title: d.type === 'post' || d.type === 'build' ? null : d.title,
			body: d.body,
			flair: d.flair,
			communityId: d.communityId || null,
			communityFlairId: (d.communityId && d.communityFlairId) || null,
			alsoMain: d.alsoMain,
			isMature: data.adult && d.isMature,
			aiAssisted: d.aiAssisted,
			feedbackMode: d.feedbackMode || null,
			link: d.link || null,
			hubId: d.type === 'build' || d.type === 'devlog' ? d.hubId || null : null,
			newsItemId: d.type === 'discussion' && d.newsItemId ? d.newsItemId : null,
			quoteOf: (d.type === 'post' || d.type === 'discussion') && d.quoteOf ? d.quoteOf : null,
			images: images.map(({ key, alt, ai }) => ({ key, alt, ai })),
			build:
				d.type === 'build'
					? {
							name: d.build.name,
							oneLiner: d.build.oneLiner,
							status: d.build.status,
							links: d.build.links,
							stack: d.build.stack,
							coverKey: cover[0]?.key ?? null
						}
					: undefined,
			contentAck
		};
	}

	function untilText(at: number) {
		const mins = Math.max(1, Math.ceil((at - Date.now()) / 60_000));
		const h = Math.floor(mins / 60);
		return h ? `${h}h ${mins % 60}m` : `${mins}m`;
	}

	const hubOptions = $derived([
		{ value: '', label: 'No project hub' },
		...hubs.map((h) => ({ value: h.id, label: h.name }))
	]);

	async function createHub() {
		const name = newHub.trim();
		if (!name) return void (hubError = 'Give the hub a name.');
		hubBusy = true;
		hubError = null;
		const res = await api<{ id: string; name: string }>('/hubs', { body: { name } });
		hubBusy = false;
		if (!res.ok) return void (hubError = res.message);
		hubs = [{ id: res.data.id, name: res.data.name }, ...hubs];
		d.hubId = res.data.id;
		newHub = '';
	}

	// Link preview with the same safe unfurler the server uses after posting.
	let linkTimer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const url = d.link.trim();
		clearTimeout(linkTimer);
		linkPreview = null;
		if (d.type === 'build' || !/^https:\/\/[^\s]+\.[^\s]+/.test(url)) return;
		linkTimer = setTimeout(async () => {
			previewing = true;
			const res = await api<{ preview: Preview | null }>('/unfurl', { body: { url } });
			previewing = false;
			if (res.ok && d.link.trim() === url) linkPreview = res.data.preview;
		}, 800);
		return () => clearTimeout(linkTimer);
	});

	// The community's own post flairs: from the picked community, or the post's (edit).
	const communityFlairs = $derived(
		data.editId
			? data.editFlairs
			: (data.communities.find((c) => c.id === d.communityId)?.flairs ?? [])
	);
	// A flair from another community doesn't carry over when the community changes.
	$effect(() => {
		if (d.communityFlairId && !communityFlairs.some((f) => f.id === d.communityFlairId))
			d.communityFlairId = '';
	});

	function check(): boolean {
		const e: Record<string, string> = {};
		if (!d.flair) e.flair = 'Pick a flair.';
		if (d.communityId && !d.communityFlairId && communityFlairs.length)
			e.communityFlair = 'Pick a flair for this community.';
		if (needsTitle && !d.title.trim()) e.title = 'Add a title.';
		if (d.type === 'build') {
			if (!d.build.name.trim()) e.name = 'Give your build a name.';
			if (!d.build.oneLiner.trim()) e.oneLiner = 'Add a one-liner.';
		} else if (!d.body.trim()) e.body = 'Write something first.';
		if (length > max) e.body = `That's over ${max.toLocaleString('en-GB')} characters.`;
		if (cover.some((i) => !i.alt.trim())) e.cover = 'Add alt text to the cover.';
		if (images.some((i) => !i.alt.trim())) e.images = 'Add alt text to every image.';
		fieldErrors = e;
		return Object.keys(e).length === 0;
	}

	async function submit(ev?: Event) {
		ev?.preventDefault();
		if (busy || !check()) return;
		busy = true;
		error = null;
		const content = draftText();
		if (data.adult && !d.isMature && content && checkedMature !== content) {
			const result = await api<{ suggest: boolean }>('/moderation/suggest', {
				body: { kind: 'mature', text: content }
			});
			if (draftText() !== content) {
				busy = false;
				return;
			}
			checkedMature = content;
			if (!d.isMature && result.ok && result.data.suggest) {
				suggestedMature = content;
				busy = false;
				return;
			}
		}
		suggestedMature = '';
		const token = human ? await human.token() : null;
		const res = data.editId
			? await api<{ url: string }>(`/posts/${data.editId}`, {
					method: 'PATCH',
					body: payload(null)
				})
			: await api<{ url: string; status: 'live' | 'held'; heldReason: string | null }>('/posts', {
					body: payload(token)
				});
		busy = false;
		if (!res.ok) {
			if (res.status === 428) return void (ackOpen = true);
			// Turnstile tokens are single-use; the server may have spent this one.
			human?.refresh();
			if (res.code === 'self_promo_cooldown') {
				const at = Number(res.headers.get('x-available-at'));
				error = at ? `Next Show & Tell in ${untilText(at)}` : res.message;
			} else error = res.message;
			return;
		}
		localStorage.removeItem(storageKey);
		const held = 'status' in res.data && res.data.status === 'held';
		const heldText =
			'heldReason' in res.data && res.data.heldReason === 'human_check'
				? 'Your post is waiting for a quick review.'
				: 'Your build is waiting for a quick review.';
		toast('success', data.editId ? 'Changes saved' : held ? heldText : 'Posted');
		const first = !data.editId && data.firstPost;
		// A new build's page asks whether to list it on Discover builds (the leaderboard).
		const params = [
			...(first ? ['welcome=1'] : []),
			...(!data.editId && d.type === 'build' && !held ? ['published=1'] : [])
		];
		await goto(res.data.url + (params.length ? `?${params.join('&')}` : ''));
	}

	function shortcut(node: HTMLElement) {
		const onkey = (e: KeyboardEvent) => {
			if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit(e);
		};
		node.addEventListener('keydown', onkey);
		return { destroy: () => node.removeEventListener('keydown', onkey) };
	}
</script>

<svelte:head><title>{data.editId ? 'Edit post' : 'New post'} · cleed.</title></svelte:head>

<form class="editor" onsubmit={submit} use:shortcut novalidate>
	<h1>{data.editId ? 'Edit post' : 'New post'}</h1>

	{#if restore}
		<div class="restore" role="status">
			<span>You have a draft from <RelativeTime at={restore.at} /> ago.</span>
			<Button size="sm" variant="primary" onclick={() => restoreDraft(true)}>Restore</Button>
			<Button size="sm" variant="ghost" onclick={() => restoreDraft(false)}>Discard</Button>
		</div>
	{/if}

	<Tabs variant="segmented" label="Post type" tabs={TYPES} active={d.type} onselect={setType} />

	{#if d.type === 'build'}
		{#if data.buildMode === 'queue'}
			<p class="note">
				Builder status lets you post builds straight away. Until then, one build waits for a quick
				review.
			</p>
		{/if}
		<div class="grid2">
			<TextField
				label="Build name"
				bind:value={d.build.name}
				maxlength={BUILD_NAME_MAX}
				required
				error={fieldErrors.name}
			/>
			<TextField
				label="One-liner"
				bind:value={d.build.oneLiner}
				maxlength={ONE_LINER_MAX}
				required
				error={fieldErrors.oneLiner}
			/>
		</div>
		<Select label="Status" options={STATUSES} bind:value={d.build.status} />
		<fieldset class="links">
			<legend>Links (up to 4)</legend>
			{#each LINKS as l (l.id)}
				<TextField
					label={l.label}
					kind="url"
					placeholder="https://"
					bind:value={d.build.links[l.id]}
				/>
			{/each}
		</fieldset>
		<TagInput label="Stack" bind:tags={d.build.stack} max={MAX_STACK} />
		{#if data.uploadsEnabled}
			<div class="cover">
				<p class="label">Cover image (optional)</p>
				<ImageUploader bind:images={cover} max={1} />
				{#if fieldErrors.cover}<p class="error" role="alert">{fieldErrors.cover}</p>{/if}
			</div>
		{/if}
	{/if}

	{#if (d.type === 'build' || d.type === 'devlog') && !data.editId}
		<fieldset class="hub">
			<legend>Project hub</legend>
			<p class="muted">A hub groups a build and its devlogs into one timeline.</p>
			{#if hubs.length}
				<Select label="Hub" options={hubOptions} bind:value={d.hubId} />
			{/if}
			<div class="newhub">
				<TextField
					label="New hub name"
					bind:value={newHub}
					maxlength={60}
					error={hubError ?? undefined}
				/>
				<Button size="sm" variant="secondary" loading={hubBusy} onclick={createHub}>
					Create hub
				</Button>
			</div>
		</fieldset>
	{/if}

	{#if d.type !== 'post' && d.type !== 'build'}
		<TextField
			label="Title"
			bind:value={d.title}
			maxlength={TITLE_MAX}
			required
			error={fieldErrors.title}
		/>
	{/if}

	<div class="body" class:wide>
		{#if !wide}
			<Tabs
				variant="segmented"
				label="Editor view"
				tabs={[
					{ id: 'write', label: 'Write' },
					{ id: 'preview', label: 'Preview' }
				]}
				active={mode}
				onselect={(m) => (mode = m as 'write' | 'preview')}
			/>
		{/if}
		{#if wide || mode === 'write'}
			<TextField
				label={d.type === 'build' ? 'Description' : 'Body'}
				kind="multiline"
				rows={d.type === 'post' ? 5 : 14}
				bind:value={d.body}
				maxlength={max}
				error={fieldErrors.body}
				hint="Markdown works."
			/>
		{/if}
		{#if wide || mode === 'preview'}
			<section class="preview" aria-label="Preview">
				{#if previewError}
					<p class="error" role="alert">{previewError}</p>
				{:else if previewHtml}
					<Markdown html={previewHtml} />
				{:else}
					<p class="muted">Nothing to preview yet.</p>
				{/if}
			</section>
		{/if}
	</div>

	<details class="cheats">
		<summary>Markdown cheat sheet</summary>
		<dl>
			<dt><code>**bold**</code></dt>
			<dd><strong>bold</strong></dd>
			<dt><code>_italic_</code></dt>
			<dd><em>italic</em></dd>
			<dt><code>[text](https://…)</code></dt>
			<dd>link</dd>
			<dt><code>- item</code></dt>
			<dd>list</dd>
			<dt><code>> quote</code></dt>
			<dd>quote</dd>
			<dt><code>```js</code></dt>
			<dd>code block with a language</dd>
		</dl>
	</details>

	{#if data.uploadsEnabled}
		<ImageUploader bind:images max={MAX_IMAGES} />
		{#if fieldErrors.images}<p class="error" role="alert">{fieldErrors.images}</p>{/if}
	{/if}

	{#if data.news && d.type === 'discussion' && d.newsItemId === data.news.id}
		<div class="news-attached" aria-label="Attached news">
			<span class="muted">News · {data.news.source}</span>
			<strong>{data.news.title}</strong>
			<Button size="sm" variant="ghost" onclick={() => (d.newsItemId = '')}>
				Remove news card
			</Button>
		</div>
	{/if}

	{#if data.quote && !data.quote.gone && d.quoteOf && (d.type === 'post' || d.type === 'discussion')}
		<div class="news-attached" aria-label="Quoted post">
			<span class="muted">Quoting</span>
			<QuoteEmbed quote={data.quote} />
			<Button size="sm" variant="ghost" onclick={() => (d.quoteOf = '')}>Remove quote</Button>
		</div>
	{/if}

	{#if d.type !== 'build'}
		<TextField label="Link" kind="url" placeholder="https://" bind:value={d.link} />
		{#if previewing}
			<p class="muted" role="status">Loading link preview…</p>
		{:else if linkPreview && (linkPreview.title || linkPreview.description)}
			<div class="link-preview" aria-label="Link preview">
				{#if linkPreview.site}<span class="muted">{linkPreview.site}</span>{/if}
				{#if linkPreview.title}<strong>{linkPreview.title}</strong>{/if}
				{#if linkPreview.description}<span>{linkPreview.description}</span>{/if}
			</div>
		{/if}
	{/if}

	<fieldset class="flairs">
		<legend>Flair</legend>
		<div class="chips">
			{#each FLAIRS as f (f.id)}
				<FlairChip
					flair={f.id}
					selectable
					selected={d.flair === f.id}
					onclick={() => (d.flair = f.id as Flair)}
				/>
			{/each}
		</div>
		{#if fieldErrors.flair}<p class="error" role="alert">{fieldErrors.flair}</p>{/if}
	</fieldset>

	{#if data.editId}
		<!-- A post stays where it was posted; the server ignores a changed community on edit (L6). -->
		{#if d.communityId}
			{@const here = data.communities.find((c) => c.id === d.communityId)}
			<p class="muted">Posted in {here ? here.name : 'a community'}.</p>
			{#if communityFlairs.length}
				<CommunityFlairPicker
					label="Community flair"
					flairs={communityFlairs}
					bind:value={d.communityFlairId}
					error={fieldErrors.communityFlair}
				/>
			{/if}
		{/if}
	{:else if data.communities.length}
		<Select label="Where" options={communityOptions} bind:value={d.communityId} />
		{#if d.communityId}
			{@const picked = data.communities.find((c) => c.id === d.communityId)}
			{#if picked && !picked.ready}
				<p class="error" role="alert">
					Accept the rules of {picked.name} before posting there.
					<a href="/c/{picked.slug}">Finish joining</a>
				</p>
			{/if}
			{#if communityFlairs.length}
				<CommunityFlairPicker
					label="Community flair (required)"
					flairs={communityFlairs}
					bind:value={d.communityFlairId}
					error={fieldErrors.communityFlair}
				/>
			{/if}
			{#if picked?.rules.length}
				<details class="community-rules">
					<summary>{picked.name} rules ({picked.rules.length})</summary>
					<ol>
						{#each picked.rules as r, i (i)}<li><strong>{r.title}</strong> {r.text}</li>{/each}
					</ol>
				</details>
			{/if}
			<Checkbox bind:checked={d.alsoMain}>Also share to main feed</Checkbox>
		{/if}
	{/if}

	<div class="tags">
		<Toggle bind:checked={d.aiAssisted}>AI-assisted</Toggle>
		<Select label="Feedback mode" options={FEEDBACK} bind:value={d.feedbackMode} />
		{#if data.adult}
			<Toggle bind:checked={d.isMature}>Mature</Toggle>
			{#if suggestedMature && suggestedMature === draftText() && !d.isMature}
				<div role="status">
					<p>This may need a Mature label.</p>
					<Button
						size="sm"
						onclick={() => {
							d.isMature = true;
							suggestedMature = '';
						}}
					>
						Mark Mature
					</Button>
					<Button
						size="sm"
						variant="ghost"
						onclick={() => {
							suggestedMature = '';
							void submit();
						}}
					>
						Post anyway
					</Button>
				</div>
			{/if}
		{/if}
	</div>

	{#if data.humanCheck}<HumanCheck bind:this={human} config={data.humanCheck} />{/if}

	{#if error}<p class="error" role="alert">{error}</p>{/if}

	<footer class="submit">
		<span class="muted" aria-live="polite">
			{length.toLocaleString('en-GB')}/{max.toLocaleString('en-GB')}
			{#if saved}· Draft saved{/if}
		</span>
		<Button type="submit" variant="primary" loading={busy} needsNetwork>
			{data.editId ? 'Save changes' : d.type === 'build' ? 'Post build' : 'Post'}
		</Button>
	</footer>
	<p class="note">
		Posts are checked by AI for safety; people make the final call. <a href="/modlog">Learn more</a>
	</p>
</form>

<ContentAckDialog
	bind:open={ackOpen}
	onaccept={() => {
		contentAck = true;
		void submit();
	}}
/>

<style>
	.editor {
		display: grid;
		gap: var(--space-4);
		padding: var(--space-4) 0 var(--space-7);
		min-width: 0;
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: var(--space-3);
		min-width: 0;
	}

	legend {
		margin-bottom: var(--space-2);
		font-weight: 600;
	}

	.grid2 {
		display: grid;
		gap: var(--space-3);
	}

	.cover {
		display: grid;
		gap: var(--space-2);
	}

	.label {
		margin: 0;
		font-weight: 600;
	}

	.hub p {
		margin: 0;
	}

	.newhub {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: end;
	}

	.newhub > :global(:first-child) {
		flex: 1 1 14rem;
	}

	.community-rules {
		padding: var(--space-3);
		border-radius: var(--radius-input);
		border: 1px solid var(--rule);
		font-size: var(--text-secondary);
	}

	.community-rules summary {
		min-height: var(--tap);
		display: flex;
		align-items: center;
		cursor: pointer;
		font-weight: 600;
	}

	.community-rules ol {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding-left: var(--space-5);
	}

	.news-attached {
		display: grid;
		justify-items: start;
		gap: var(--space-1);
		padding: var(--space-3);
		border-radius: var(--radius-input);
		border: 1px solid var(--rule);
	}

	.link-preview {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
		overflow-wrap: anywhere;
	}

	.restore {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	.restore span {
		flex: 1;
	}

	.body {
		display: grid;
		gap: var(--space-3);
		min-width: 0;
	}

	.body.wide {
		grid-template-columns: 1fr 1fr;
		align-items: start;
	}

	.preview {
		min-height: 120px;
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		border: 1px solid var(--rule);
		overflow-wrap: anywhere;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.tags {
		display: grid;
		gap: var(--space-3);
	}

	.cheats summary {
		min-height: var(--tap);
		display: flex;
		align-items: center;
		cursor: pointer;
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.cheats summary:hover {
		color: var(--text);
	}

	.cheats summary:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.cheats dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: var(--space-2) var(--space-4);
		margin: 0;
		font-size: var(--text-secondary);
	}

	.cheats dd {
		margin: 0;
	}

	.submit {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.muted,
	.note {
		color: var(--muted);
		font-size: var(--text-secondary);
		margin: 0;
	}

	.error {
		margin: 0;
		color: var(--danger-text);
	}

	@media (width >= 768px) {
		.grid2 {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
