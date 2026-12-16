<!-- Step 5, First post: launch an imported build (template prefilled) or a "Say hi" post.
     Ends on the post page, which then offers to turn on notifications. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import ContentAckDialog from '#lib/components/ContentAckDialog.svelte';
	import HumanCheck from '#lib/components/HumanCheck.svelte';
	import type { TurnstileConfig } from '#lib/client/turnstile.ts';
	import { goto } from '$app/navigation';
	import { api } from '#lib/client/api.ts';

	type Build = { id: string; name: string; oneLiner: string; repo: string | null };
	let {
		builds,
		needsAck,
		humanCheck
	}: { builds: Build[]; needsAck: boolean; humanCheck: TurnstileConfig | null } = $props();
	let human: HumanCheck | undefined = $state();

	const template = (b: Build) => `${b.oneLiner}\n\nWhat it does:\n\nWhat I'd like feedback on:`;
	let kind = $state(untrack(() => (builds.length ? builds[0]!.id : 'hi')));
	let body = $state(untrack(() => (builds.length ? template(builds[0]!) : '')));
	let busy = $state(false);
	let error = $state('');
	let ackOpen = $state(false);

	const options = $derived([
		...builds.map((b) => ({ value: b.id, label: `Launch ${b.name}` })),
		{ value: 'hi', label: 'Say hi' }
	]);
	function choose(v: string) {
		kind = v;
		const b = builds.find((x) => x.id === v);
		body = b ? template(b) : '';
	}

	async function send(contentAck: boolean, skip = false) {
		busy = true;
		error = '';
		const turnstileToken = !skip && human ? await human.token() : null;
		const payload = skip
			? { skip: true }
			: kind === 'hi'
				? { kind: 'hi', body, contentAck, turnstileToken }
				: { kind: 'launch', postId: kind, body, contentAck, turnstileToken };
		const res = await api<{ next: string; notifyPrompt: boolean }>('/onboarding/5', {
			body: payload
		});
		busy = false;
		if (!res.ok) {
			human?.refresh();
			return void (error = res.message);
		}
		const next = res.data.next === '/' ? '/' : `${res.data.next}?welcome=1`;
		await goto(next, { invalidateAll: true });
	}

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!body.trim()) return void (error = 'Write something first.');
		if (needsAck) ackOpen = true;
		else send(false);
	}
</script>

<form onsubmit={submit} novalidate>
	{#if builds.length}
		<p class="label" id="first-label">What would you like to post?</p>
		<div class="choices" role="group" aria-labelledby="first-label">
			{#each options as o (o.value)}
				<button
					type="button"
					class="choice"
					aria-pressed={kind === o.value}
					onclick={() => choose(o.value)}
				>
					{o.label}
				</button>
			{/each}
		</div>
	{/if}
	<TextField
		kind="multiline"
		rows={kind === 'hi' ? 4 : 8}
		label={kind === 'hi' ? 'Say hi' : 'Launch post'}
		placeholder={kind === 'hi' ? 'Who are you and what are you building?' : undefined}
		maxlength={kind === 'hi' ? 500 : 20000}
		bind:value={body}
	/>
	<p class="note">
		Posts are checked by AI for safety; people make the final call. <a
			href="/legal/moderation"
			target="_blank"
			rel="noopener"
		>
			Learn more
		</a>
	</p>
	{#if humanCheck}<HumanCheck bind:this={human} config={humanCheck} />{/if}
	{#if error}<p class="error" role="alert">{error}</p>{/if}
	<Button type="submit" variant="primary" full loading={busy} needsNetwork>Post</Button>
	<Button variant="ghost" full disabled={busy} onclick={() => send(false, true)}>
		Skip for now
	</Button>
</form>
<ContentAckDialog bind:open={ackOpen} onaccept={() => send(true)} />

<style>
	form {
		display: grid;
		gap: var(--space-4);
	}

	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.choice {
		min-height: var(--control);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-size: var(--text-secondary);
		cursor: pointer;
	}

	.choice:hover {
		border-color: var(--muted);
		color: var(--text);
	}

	.choice:active {
		background: var(--pressed);
	}

	.choice[aria-pressed='true'] {
		border-color: var(--text);
		background: var(--raised);
		color: var(--text);
		font-weight: 550;
	}

	@media (pointer: coarse) {
		.choice {
			min-height: var(--tap);
		}
	}

	.choice:focus-visible {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.label {
		font-weight: 600;
		margin: 0;
	}

	.note {
		color: var(--muted);
		font-size: var(--text-secondary);
		margin: 0;
	}

	.error {
		color: var(--danger-text);
		margin: 0;
	}
</style>
