<!--
  Settings › Notifications: event × channel toggles (Bell, Push, Telegram, Discord), quiet
  hours (default 22:00–08:00 IST), "Bundle pushes", push devices with Remove, test push.
  Every field saves on change with an inline "Saved".
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import Toggle from '#lib/components/Toggle.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PushPrompt from '#lib/components/PushPrompt.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const s = $derived(data.settings);

	const CHANNELS = [
		{ id: 'bell', label: 'Bell' },
		{ id: 'push', label: 'Push' },
		{ id: 'telegram', label: 'Telegram' },
		{ id: 'discord', label: 'Discord' }
	];
	let savedAt = $state<string | null>(null);
	let pushOpen = $state(false);
	let quiet = $state({ enabled: true, start: '22:00', end: '08:00' });
	$effect.pre(() => {
		if (data.settings) quiet = { ...data.settings.quietHours };
	});

	async function save(field: string, body: Record<string, unknown>) {
		const res = await api('/me/notify-settings', { method: 'PUT', body });
		if (!res.ok) {
			toast('error', res.message);
			await invalidateAll();
			return;
		}
		savedAt = field;
	}

	async function removeDevice(id: string) {
		const res = await api('/push/subscribe', { method: 'DELETE', body: { id } });
		if (res.ok) await invalidateAll();
		else toast('error', res.message);
	}

	async function testPush() {
		const res = await api('/push/test', { body: {} });
		toast(
			res.ok ? 'success' : 'error',
			res.ok
				? 'Test notification sent'
				: `${res.message} (Code ${res.status ? 'PUSH-SEND-' + res.status : 'PUSH-NET'})`
		);
	}
</script>

<svelte:head><title>Notification settings · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Notifications</h2>
	{#if !s}
		<EmptyState
			title="Couldn’t load your settings"
			text="Something went wrong on our side. Try again in a minute."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else}
		<div class="grid-wrap">
			<table>
				<caption class="visually-hidden">Which channel each notification uses</caption>
				<thead>
					<tr>
						<th scope="col">Event</th>
						{#each CHANNELS as c (c.id)}<th scope="col">{c.label}</th>{/each}
					</tr>
				</thead>
				<tbody>
					{#each s.events as e (e.type)}
						<tr>
							<th scope="row">
								{e.label}
								{#if savedAt === e.type}<span class="saved" role="status">Saved</span>{/if}
							</th>
							{#each CHANNELS as c (c.id)}
								<td>
									{#if c.id in e.channels}
										<span class="cell">
											<Toggle
												checked={e.channels[c.id]}
												disabled={(c.id === 'telegram' && !s.telegram) ||
													(c.id === 'discord' && !s.discord)}
												onchange={(on) => save(e.type, { notify: { [e.type]: { [c.id]: on } } })}
											>
												<span class="visually-hidden">{e.label}: {c.label}</span>
											</Toggle>
										</span>
									{:else}
										<span class="muted" aria-hidden="true">—</span>
									{/if}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if !s.telegram || !s.discord}
			<p class="muted">
				Telegram and Discord switches unlock once connected in
				<a href="/settings/connections">Connections</a>.
			</p>
		{/if}

		<fieldset>
			<legend>
				Quiet hours (IST, UTC+5:30)
				{#if savedAt === 'quiet'}<span class="saved" role="status">Saved</span>{/if}
			</legend>
			<Toggle bind:checked={quiet.enabled} onchange={() => save('quiet', { quietHours: quiet })}>
				Hold pushes and chat messages until morning
			</Toggle>
			<div class="times">
				<label>
					From
					<input
						type="time"
						bind:value={quiet.start}
						disabled={!quiet.enabled}
						onchange={() => save('quiet', { quietHours: quiet })}
					/>
				</label>
				<label>
					To
					<input
						type="time"
						bind:value={quiet.end}
						disabled={!quiet.enabled}
						onchange={() => save('quiet', { quietHours: quiet })}
					/>
				</label>
			</div>
		</fieldset>

		<Toggle checked={s.bundlePush} onchange={(on) => save('bundle', { bundlePush: on })}>
			Bundle pushes (at most 1 every 10 minutes)
		</Toggle>
		{#if savedAt === 'bundle'}<span class="saved" role="status">Saved</span>{/if}

		<h3>Devices with push</h3>
		{#if s.devices.length}
			<ul class="devices">
				{#each s.devices as d (d.id)}
					<li>
						<span class="who">
							{d.label}
							<span class="muted">added <RelativeTime at={d.createdAt} /></span>
						</span>
						<Button size="sm" variant="ghost" onclick={() => removeDevice(d.id)}>Remove</Button>
					</li>
				{/each}
			</ul>
			<div class="row">
				<Button onclick={testPush}>Send test notification</Button>
				<Button variant="ghost" onclick={() => (pushOpen = true)}>Add this device</Button>
			</div>
		{:else}
			<p class="muted">No devices yet.</p>
			<div class="row">
				<Button variant="primary" onclick={() => (pushOpen = true)}>Turn on push</Button>
			</div>
		{/if}
	{/if}
</section>

<PushPrompt bind:open={pushOpen} onclose={() => invalidateAll()} />

<style>
	.page {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		font-size: var(--text-small-heading);
		margin: var(--space-3) 0 0;
	}

	p {
		margin: 0;
	}

	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.grid-wrap {
		overflow-x: auto;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-secondary);
	}

	th,
	td {
		padding: var(--space-2) var(--space-1);
		border-bottom: 1px solid var(--rule);
		text-align: center;
	}

	thead th {
		color: var(--muted);
		font-size: var(--text-caption);
		font-weight: 550;
		white-space: nowrap;
	}

	th[scope='row'],
	thead th:first-child {
		padding-left: 0;
		text-align: left;
		font-weight: 400;
	}

	thead th:first-child {
		font-weight: 550;
	}

	.cell {
		display: inline-flex;
		justify-content: center;
	}

	.cell :global(.row) {
		gap: 0;
	}

	input[type='time']:focus {
		border-color: var(--accent-text);
		outline: none;
	}

	.saved {
		margin-left: var(--space-2);
		color: var(--text);
		font-size: var(--text-caption);
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
		display: grid;
		gap: var(--space-3);
	}

	legend {
		margin-bottom: var(--space-2);
		font-weight: 600;
	}

	.times {
		display: flex;
		gap: var(--space-4);
		flex-wrap: wrap;
	}

	.times label {
		display: grid;
		gap: var(--space-1);
		font-size: var(--text-secondary);
		color: var(--muted);
	}

	input[type='time'] {
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 1px solid var(--rule);
		border-radius: var(--radius-input);
		background: var(--well);
		color: var(--text);
		font: inherit;
	}

	.devices {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--rule);
		list-style: none;
	}

	.devices li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) 0;
		border-bottom: 1px solid var(--rule);
	}

	.who {
		flex: 1;
		display: grid;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.row {
		display: flex;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
</style>
