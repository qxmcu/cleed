<!--
  Settings › Privacy and safety: blocked people, blocked communities, muted people, people hidden from your posts'
  comments (each with an undo), muted words (up to 50), who can @mention you, and (adults) whether
  search engines may show your profile. Teens see that their profile is hidden from search engines.
  States: loaded, empty lists, error.
-->
<script lang="ts">
	import { invalidate } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import RadioGroup from '#lib/components/RadioGroup.svelte';
	import TagInput from '#lib/components/TagInput.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const p = $derived(data.privacy);

	let busy = $state<string | null>(null);
	async function undo(kind: 'block' | 'mute' | 'hide_comments', id: string, label: string) {
		busy = kind + id;
		const path =
			kind === 'block'
				? `/block/${id}`
				: `/mute/${id}${kind === 'hide_comments' ? '?kind=hide_comments' : ''}`;
		const res = await api(path, { method: 'DELETE' });
		busy = null;
		if (!res.ok) return toast('error', res.message);
		toast('success', label);
		await invalidate('app:privacy');
	}

	async function unblockCommunity(slug: string, name: string) {
		busy = 'c:' + slug;
		const res = await api(`/communities/${slug}/block`, { method: 'DELETE' });
		busy = null;
		if (!res.ok) return toast('error', res.message);
		toast('success', `Unblocked c/${name}`);
		await invalidate('app:privacy');
	}

	// svelte-ignore state_referenced_locally
	let words = $state<string[]>([...(data.privacy?.mutedWords ?? [])]);
	let savingWords = $state(false);
	async function saveWords() {
		savingWords = true;
		const res = await api<{ words: string[] }>('/me/muted-words', {
			method: 'PUT',
			body: { words }
		});
		savingWords = false;
		if (!res.ok) return toast('error', res.message);
		words = res.data.words;
		toast('success', 'Saved');
	}

	// svelte-ignore state_referenced_locally
	let mentions = $state<string>(data.privacy?.mentions ?? 'everyone');
	// svelte-ignore state_referenced_locally
	let savedMentions = data.privacy?.mentions ?? 'everyone';
	$effect(() => {
		if (mentions === savedMentions) return;
		const next = mentions;
		void api('/me/prefs', { method: 'PATCH', body: { mentions: next } }).then((res) => {
			if (res.ok) {
				savedMentions = next;
				toast('success', 'Saved');
			} else {
				toast('error', res.message);
				mentions = savedMentions;
			}
		});
	});

	// svelte-ignore state_referenced_locally
	let searchIndex = $state(data.privacy?.searchIndex ?? false);
	async function saveIndex(value: boolean) {
		const res = await api('/me/prefs', { method: 'PATCH', body: { searchIndex: value } });
		if (!res.ok) {
			searchIndex = !value;
			return toast('error', res.message);
		}
		toast('success', 'Saved');
	}
</script>

<svelte:head><title>Privacy and safety · Settings · cleed.</title></svelte:head>

<section class="page" aria-labelledby="privacy-h">
	<h2 id="privacy-h">Privacy and safety</h2>
	{#if data.failed || !p}
		<p class="error" role="alert">This page isn’t loading. Try again in a minute.</p>
	{:else}
		{#snippet people(
			title: string,
			list: { id: string; handle: string; name: string }[],
			kind: 'block' | 'mute' | 'hide_comments',
			action: string,
			done: string,
			empty: string
		)}
			<div class="card">
				<h3>{title}</h3>
				{#if list.length}
					<ul class="list">
						{#each list as person (person.id)}
							<li>
								<a href="/@{person.handle}">
									{person.name} <span class="muted">@{person.handle}</span>
								</a>
								<Button
									variant="secondary"
									loading={busy === kind + person.id}
									onclick={() => undo(kind, person.id, done)}
									aria-label="{action} {person.name}"
								>
									{action}
								</Button>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="muted">{empty}</p>
				{/if}
			</div>
		{/snippet}
		{@render people(
			'Blocked',
			p.blocked,
			'block',
			'Unblock',
			'Unblocked',
			'You haven’t blocked anyone.'
		)}
		<div class="card">
			<h3>Blocked communities</h3>
			{#if p.blockedCommunities.length}
				<ul class="list">
					{#each p.blockedCommunities as c (c.slug)}
						<li>
							<a href="/c/{c.slug}">c/{c.slug} <span class="muted">{c.name}</span></a>
							<Button
								variant="secondary"
								loading={busy === 'c:' + c.slug}
								onclick={() => unblockCommunity(c.slug, c.slug)}
								aria-label="Unblock c/{c.slug}"
							>
								Unblock
							</Button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">You haven’t blocked any communities.</p>
			{/if}
		</div>
		{@render people('Muted', p.muted, 'mute', 'Unmute', 'Unmuted', 'You haven’t muted anyone.')}
		{@render people(
			'Hidden from your posts’ comments',
			p.hidden,
			'hide_comments',
			'Show comments',
			'Their comments show again',
			'Nobody’s comments are hidden on your posts.'
		)}

		<div class="card">
			<h3>Muted words</h3>
			<p class="muted">Posts and comments with these words are hidden for you. Up to 50.</p>
			<TagInput label="Muted words" bind:tags={words} max={50} />
			<Button variant="secondary" loading={savingWords} onclick={saveWords}>
				Save muted words
			</Button>
		</div>

		<div class="card">
			<h3>Mentions</h3>
			<RadioGroup
				legend="Who can @mention you"
				name="mentions"
				options={[
					{ value: 'everyone', label: 'Everyone' },
					{ value: 'following', label: 'People I follow' }
				]}
				bind:value={mentions}
			/>
		</div>

		<div class="card toggles">
			<h3>Search engines</h3>
			{#if p.adult}
				<Toggle bind:checked={searchIndex} onchange={(v) => saveIndex(v)}>
					Allow search engines to show my profile
				</Toggle>
			{:else}
				<p class="muted">Your profile is hidden from search engines while you’re under 18.</p>
			{/if}
		</div>
	{/if}
</section>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-section);
	}

	h3 {
		margin: 0;
		font-size: var(--text-small-heading);
	}

	.card {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
		padding: var(--space-4);
		border: 1px solid var(--rule);
		border-radius: var(--radius-card);
	}

	.toggles {
		justify-items: stretch;
	}

	.list {
		display: grid;
		gap: var(--space-2);
		width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.list li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: var(--space-2);
	}

	.list a {
		color: var(--text);
		text-decoration: none;
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}

	.error {
		margin: 0;
		color: var(--danger-text);
	}
</style>
