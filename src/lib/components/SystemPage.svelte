<!-- System page body: illustration, heading, one plain sentence, one way forward. -->
<script lang="ts">
	import { RotateCw } from '@lucide/svelte';
	import type { SystemState } from '#lib/shared/system-states.ts';
	import Illustration from './Illustration.svelte';
	import Button from './Button.svelte';
	import CountdownChip from './CountdownChip.svelte';

	let { state: s }: { state: SystemState } = $props();
	const until = $derived(s.countdown ? Date.now() + s.countdown * 1000 : 0);
	let waiting = $state(true);
</script>

<section class="system" aria-labelledby="system-title" data-state={s.key}>
	<Illustration name={s.illustration} size="md" />
	<h1 id="system-title">{s.title}</h1>
	<p class="text">{s.text}</p>
	{#if s.countdown}
		<CountdownChip
			{until}
			label="Retrying in"
			doneLabel="Retrying"
			ondone={() => {
				waiting = false;
				location.reload();
			}}
		/>
	{/if}
	<div class="actions">
		{#each s.actions as a (a.label)}
			{#if a.kind === 'link'}
				<Button href={a.href} variant={a.primary ? 'primary' : 'secondary'}>{a.label}</Button>
			{:else if a.kind === 'back'}
				<Button onclick={() => (history.length > 1 ? history.back() : location.assign('/'))}>
					{a.label}
				</Button>
			{:else}
				<Button
					variant={a.primary ? 'primary' : 'secondary'}
					disabled={!!s.countdown && waiting}
					onclick={() => location.reload()}
				>
					{#snippet icon()}<RotateCw size={16} strokeWidth={1.5} />{/snippet}
					{a.label}
				</Button>
			{/if}
		{/each}
	</div>
	{#if s.errorId}
		<p class="error-id">Error ID: <code>{s.errorId}</code></p>
	{/if}
</section>

<style>
	.system {
		display: grid;
		justify-items: center;
		gap: var(--space-3);
		padding: var(--space-7) var(--space-4);
		text-align: center;
	}

	h1 {
		margin: var(--space-3) 0 0;
		font-size: var(--text-section);
	}

	.text {
		max-width: 420px;
		margin: 0;
		color: var(--muted);
		font-size: var(--text-body);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-2);
		margin-top: var(--space-3);
	}

	.error-id {
		margin: var(--space-2) 0 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	code {
		font-family: var(--font-code);
		user-select: all;
	}
</style>
