<!--
  Parent consent page (build-spec › Teen path and consent; Legal checkpoint 6): what Cleed is,
  what data is kept, what's different for teens, the verification step, then Approve or Decline.
  The link is single use and valid 7 days.
-->
<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Dialog from '#lib/components/Dialog.svelte';
	import RelativeTime from '#lib/components/RelativeTime.svelte';
	import { api } from '#lib/client/api.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let guardian = $state(false);
	let consent = $state(false);
	let verified = $state(false);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let done = $state<null | 'approved' | 'declined'>(null);
	let confirmDecline = $state(false);

	async function approve() {
		errors = {};
		const local: Record<string, string> = {};
		const handle = data.view.state === 'open' ? data.view.handle : '';
		if (!guardian) local.guardian = `Confirm you are the parent or lawful guardian of @${handle}.`;
		if (!consent) local.consent = "Consent to Cleed processing your child's data.";
		if (!verified) local.verification = 'Complete the verification step.';
		if (Object.keys(local).length) return void (errors = local);
		busy = true;
		const res = await api(`/consent/${data.token}/approve`, {
			body: { guardian, consent, verification: { confirmed: verified } }
		});
		busy = false;
		if (!res.ok) return void (errors = { form: res.message });
		done = 'approved';
	}

	async function decline() {
		busy = true;
		const res = await api(`/consent/${data.token}/decline`, { body: {} });
		busy = false;
		confirmDecline = false;
		if (!res.ok) return void (errors = { form: res.message });
		done = 'declined';
	}
</script>

<svelte:head>
	<title>Parent or guardian consent · Cleed</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="wrap">
	{#if done}
		<EmptyState
			illustration="glass-box"
			headingLevel={1}
			title={done === 'approved' ? 'Approved' : 'Declined'}
			text={done === 'approved'
				? 'Thanks, you can withdraw anytime at /legal/teens.'
				: 'The account and its data have been deleted. Thanks for letting us know.'}
		/>
	{:else if data.view.state !== 'open'}
		<EmptyState
			illustration="teen-waiting"
			headingLevel={1}
			title={data.view.state === 'expired'
				? 'This link has expired'
				: data.view.state === 'used'
					? 'This link has already been used'
					: 'This link isn’t valid'}
			text="Ask your child to send a new email from their Cleed account."
		/>
	{:else}
		{@const v = data.view}
		<h1>@{v.handle} wants to join Cleed</h1>
		<p class="meta">This link works once and expires <RelativeTime at={v.expiresAt} />.</p>

		<section aria-labelledby="what">
			<h2 id="what">What Cleed is</h2>
			<p>
				Cleed is a site where student and indie builders share projects, give each other structured
				feedback and take part in discussions. Moderation is done by people, with AI checks to help
				them.
			</p>
		</section>
		<section aria-labelledby="data">
			<h2 id="data">What data is kept</h2>
			<ul>
				<li>Their sign-in provider ID and email, handle, avatar, and birth month and year</li>
				<li>What they post, their votes and interests</li>
				<li>Security logs (sign-ins and devices)</li>
				<li>Your email, to ask for and record your consent</li>
			</ul>
			<p>
				Full details are in the <a href="/legal/privacy">Privacy Notice</a>. Cleed never sells data,
				shows no ads and doesn't train AI on members' posts.
			</p>
		</section>
		<section aria-labelledby="teens">
			<h2 id="teens">What's different for under-18s</h2>
			<ul>
				<li>No Mature posts, and swear masking is always on</li>
				<li>No personalised feeds based on what they read</li>
				<li>Their profile is hidden from search engines</li>
				<li>No links in posts and no builds until they turn 18</li>
			</ul>
			<p>
				More in <a href="/legal/teens">Teen Safety and Parental Consent</a>, including how to
				withdraw consent or ask for the account to be deleted.
			</p>
		</section>

		<section class="form" aria-labelledby="decide">
			<h2 id="decide">Your decision</h2>
			<Checkbox bind:checked={guardian} required error={errors.guardian}>
				I am the parent or lawful guardian of @{v.handle}
			</Checkbox>
			<Checkbox bind:checked={consent} required error={errors.consent}>
				I consent to Cleed processing my child's data as described above
			</Checkbox>
			<div class="verify">
				<h3>{v.verification.label}</h3>
				<p class="meta">{v.verification.description}</p>
				<Checkbox bind:checked={verified} required error={errors.verification}>
					Continue with verification
				</Checkbox>
			</div>
			{#if errors.form}<p class="error" role="alert">{errors.form}</p>{/if}
			<div class="row">
				<Button variant="primary" loading={busy} onclick={approve} needsNetwork>Approve</Button>
				<Button variant="ghost" onclick={() => (confirmDecline = true)}>Decline</Button>
			</div>
		</section>

		<Dialog
			bind:open={confirmDecline}
			title="Decline and delete the account?"
			variant="danger"
			confirmLabel="Decline"
			submitting={busy}
			onconfirm={decline}
		>
			<p>@{v.handle}'s account and everything in it will be deleted. This can't be undone.</p>
		</Dialog>
	{/if}
</div>

<style>
	.wrap {
		display: grid;
		gap: var(--space-5);
		max-width: 640px;
		margin: 0 auto;
		padding: var(--space-5) 0 var(--space-7);
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	h2,
	h3 {
		font-size: var(--text-body);
		font-weight: 600;
		margin: 0 0 var(--space-2);
	}

	section {
		background: var(--surface);
		border-radius: var(--radius-card);
		padding: var(--space-4);
	}

	section p,
	li {
		color: var(--muted);
	}

	ul {
		margin: 0 0 var(--space-2);
		padding-left: var(--space-5);
	}

	.form,
	.verify {
		display: grid;
		gap: var(--space-3);
	}

	.verify {
		background: var(--raised);
		border-radius: var(--radius-card);
		padding: var(--space-3);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.meta {
		color: var(--muted);
		margin: 0;
	}

	.error {
		color: var(--terracotta-text);
		margin: 0;
	}

	a {
		color: var(--terracotta-text);
	}
</style>
