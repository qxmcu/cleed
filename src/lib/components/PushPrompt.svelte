<!--
  Cleed's own push explainer sheet (Key user flow 10; Legal checkpoint 11). Shown after the
  first post or from Settings, never on first visit. Explainer → browser prompt → subscribe →
  test notification → "You're all set". Denied → offer Telegram. iPhone outside the home
  screen → Add to Home Screen steps.
-->
<script lang="ts">
	import Dialog from './Dialog.svelte';
	import Button from './Button.svelte';
	import { enablePush, pushSupport } from '#lib/client/push.ts';

	type Props = { open?: boolean; onclose?: () => void };
	let { open = $bindable(false), onclose }: Props = $props();

	type Step = 'ask' | 'done' | 'denied' | 'ios' | 'unsupported' | 'error';
	let step = $state<Step>('ask');
	let busy = $state(false);
	let error = $state<string | null>(null);

	$effect(() => {
		if (!open) return;
		const s = pushSupport();
		step = s === 'ok' ? 'ask' : s === 'ios_home_screen' ? 'ios' : 'unsupported';
	});

	const TITLES: Record<Step, string> = {
		ask: 'Want to know when someone gives feedback?',
		done: 'You’re all set',
		denied: 'Notifications are blocked',
		ios: 'Add Cleed to your Home Screen first',
		unsupported: 'This browser can’t show notifications',
		error: 'Couldn’t turn on notifications'
	};

	async function turnOn() {
		busy = true;
		error = null;
		const res = await enablePush();
		busy = false;
		if (res.ok) step = 'done';
		else if (res.reason === 'denied') step = 'denied';
		else if (res.reason === 'error') {
			step = 'error';
			error = `${res.message ?? 'Something went wrong. Try again from Settings › Notifications.'} Code: ${res.code}`;
		}
	}
</script>

<Dialog
	bind:open
	title={TITLES[step]}
	variant={step === 'ask' ? 'form' : 'info'}
	confirmLabel="Done"
	{error}
	{onclose}
>
	{#if step === 'ask'}
		<p>
			Cleed sends a notification when someone gives feedback, replies or mentions you. It only says
			who did what, never what they wrote. Change it anytime in Settings › Notifications.
		</p>
		<div class="actions">
			<Button variant="ghost" onclick={() => ((open = false), onclose?.())} disabled={busy}>
				Not now
			</Button>
			<Button variant="primary" loading={busy} onclick={turnOn}>Turn on notifications</Button>
		</div>
	{:else if step === 'done'}
		<p>A test notification is on its way to this device.</p>
	{:else if step === 'denied' || step === 'unsupported'}
		<p>You can get the same updates on Telegram instead.</p>
		<p><a href="/settings/connections">Connect Telegram</a></p>
	{:else if step === 'ios'}
		<ol>
			<li>Tap the Share button in Safari.</li>
			<li>Choose Add to Home Screen.</li>
			<li>Open Cleed from your Home Screen and turn on notifications in Settings.</li>
		</ol>
	{/if}
</Dialog>

<style>
	p {
		margin: 0 0 var(--space-3);
	}

	ol {
		margin: 0;
		padding-left: var(--space-5);
		display: grid;
		gap: var(--space-2);
	}

	a {
		color: var(--terracotta-text);
	}

	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
</style>
