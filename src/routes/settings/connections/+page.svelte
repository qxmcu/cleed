<!--
  Settings › Connections: Telegram (Connect opens the bot with a one-time code; Disconnect)
  and a Discord webhook URL (paste, test message, remove). Each shows the Legal checkpoint 10
  notice before connecting. Repo sync: check GitHub/GitLab again and import new repos as builds.
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { toast } from '#lib/components/toast.svelte.ts';
	import { api } from '#lib/client/api.ts';
	import RepoPicker from '#lib/components/builder/RepoPicker.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let tgBusy = $state(false);
	let tgOpened = $state(false);
	let dcUrl = $state('');
	let dcBusy = $state(false);
	let dcError = $state<string | undefined>();
	const REPO_ERRORS: Record<string, string> = {
		taken: 'That account is already a separate Cleed account.',
		provider: 'We couldn’t reach your repos just now. Try again in a minute.',
		cancelled: 'Repo check cancelled.',
		unverified: 'That account has no verified email.'
	};

	async function telegram(action: 'connect' | 'disconnect') {
		tgBusy = true;
		const res = await api<{ url?: string }>('/me/connections/telegram', {
			body: { action, consent: action === 'connect' }
		});
		tgBusy = false;
		if (!res.ok) return void toast('error', res.message);
		if (action === 'connect' && res.data.url) {
			window.open(res.data.url, '_blank', 'noopener');
			tgOpened = true;
		} else {
			toast('success', 'Telegram disconnected');
			await invalidateAll();
		}
	}

	async function discord(url: string | null) {
		dcBusy = true;
		dcError = undefined;
		const res = await api('/me/connections/discord', {
			method: 'PUT',
			body: { url, consent: url !== null }
		});
		dcBusy = false;
		if (!res.ok) return void (dcError = res.message);
		toast(
			'success',
			url ? 'Discord connected. A test message is in your channel.' : 'Discord removed'
		);
		dcUrl = '';
		await invalidateAll();
	}
</script>

<svelte:head><title>Connections · cleed.</title></svelte:head>

<section class="page" aria-labelledby="h">
	<h2 id="h">Connections</h2>
	{#if !data.connected}
		<EmptyState
			illustration="server-error"
			title="Couldn’t load your connections"
			text="Something went wrong on our side. Try again in a minute."
		>
			{#snippet action()}<Button onclick={() => location.reload()}>Try again</Button>{/snippet}
		</EmptyState>
	{:else}
		<article class="card" aria-labelledby="tg">
			<h3 id="tg">Telegram</h3>
			{#if data.connected.telegram}
				<p class="ok">Connected.</p>
				<Button variant="ghost" loading={tgBusy} onclick={() => telegram('disconnect')}>
					Disconnect
				</Button>
			{:else}
				<p class="notice">
					Notifications will pass through Telegram, which has its own privacy policy.
				</p>
				<Button variant="primary" loading={tgBusy} onclick={() => telegram('connect')}>
					Connect
				</Button>
				{#if tgOpened}
					<p class="muted" role="status">
						Tap Start in the Cleed bot, then <button
							type="button"
							class="inline"
							onclick={() => invalidateAll()}
						>
							check again
						</button>.
					</p>
				{/if}
			{/if}
		</article>

		<article class="card" aria-labelledby="dc">
			<h3 id="dc">Discord</h3>
			{#if data.connected.discord}
				<p class="ok">Connected to a webhook in your server.</p>
				<Button variant="ghost" loading={dcBusy} onclick={() => discord(null)}>Remove</Button>
			{:else}
				<p class="notice">
					Notifications will pass through Discord, which has its own privacy policy.
				</p>
				<form
					onsubmit={(e) => {
						e.preventDefault();
						void discord(dcUrl.trim());
					}}
				>
					<TextField
						label="Webhook URL"
						kind="url"
						placeholder="https://discord.com/api/webhooks/…"
						bind:value={dcUrl}
						error={dcError}
						hint="Channel settings › Integrations › Webhooks › Copy URL"
					/>
					<Button type="submit" variant="primary" loading={dcBusy}>Connect</Button>
				</form>
			{/if}
		</article>
	{/if}
	<article class="card" aria-labelledby="repos">
		<h3 id="repos">GitHub and GitLab repos</h3>
		{#if data.repoError}
			<p class="error" role="alert">{REPO_ERRORS[data.repoError] ?? 'Something went wrong.'}</p>
		{/if}
		{#if data.repos}
			<RepoPicker
				provider={data.repos.provider}
				repos={data.repos.repos}
				isBuilder={data.repos.isBuilder}
				needsAck={data.repos.needsAck}
				ondone={() => invalidateAll()}
			/>
		{:else}
			<p class="notice">
				Sign in with GitHub or GitLab again to see your public repos and import new ones as builds.
				Cleed reads the list once and doesn’t keep your access token.
			</p>
			<div class="row">
				<Button href="/auth/github/start?repos=sync" data-sveltekit-reload>
					Check GitHub repos
				</Button>
				<Button href="/auth/gitlab/start?repos=sync" data-sveltekit-reload>
					Check GitLab repos
				</Button>
			</div>
		{/if}
	</article>
</section>

<style>
	.page {
		display: grid;
		gap: var(--space-4);
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: 0;
	}

	h3 {
		font-size: var(--text-small-heading);
		margin: 0;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.error {
		margin: 0;
		color: var(--terracotta-text);
	}

	p {
		margin: 0;
	}

	.card {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	form {
		display: grid;
		gap: var(--space-3);
		justify-items: start;
		width: 100%;
	}

	form :global(.field) {
		width: 100%;
	}

	.notice,
	.muted {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.ok {
		color: var(--olive-text);
	}

	.inline {
		min-height: var(--tap);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--terracotta-text);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
</style>
