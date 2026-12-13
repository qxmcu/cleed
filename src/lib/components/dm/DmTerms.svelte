<!--
  DM consent checkpoint: shown once, before the first message. The box starts unticked and the
  answer is recorded in the consents table (type dm_terms, with its version).
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { LockKeyhole, Inbox, ShieldCheck, Flag, Clock } from '@lucide/svelte';
	import Button from '../Button.svelte';
	import Checkbox from '../Checkbox.svelte';
	import { api } from '#lib/client/api.ts';

	let { teen = false }: { teen?: boolean } = $props();
	let agree = $state(false);
	let error = $state<string | undefined>();
	let saving = $state(false);

	async function save() {
		if (!agree) {
			error = 'Tick the box to continue.';
			return;
		}
		saving = true;
		const res = await api('/dm/terms', { body: { agree: true } });
		saving = false;
		if (!res.ok) error = res.message;
		else await invalidateAll();
	}
</script>

<section class="terms" aria-labelledby="dm-terms-h">
	<h1 id="dm-terms-h">How messages work</h1>
	<ul>
		<li>
			<LockKeyhole size={20} strokeWidth={1.5} aria-hidden="true" />
			<span>
				Messages are private between you and the other person. Cleed stores them encrypted, but they
				are <strong>not end-to-end encrypted</strong>. Moderators can read messages only when
				someone reports them, and every time they do is logged.
			</span>
		</li>
		<li>
			<Inbox size={20} strokeWidth={1.5} aria-hidden="true" />
			<span>
				Your first message to someone is a request. They can accept, decline, block or report it.
				You can send up to 5 requests a day.
			</span>
		</li>
		<li>
			<ShieldCheck size={20} strokeWidth={1.5} aria-hidden="true" />
			<span>
				{#if teen}
					You can message other teens who follow you back, and your Trusted colleagues. Adults can’t
					message you unless you invite them as a Trusted colleague and your parent approves.
				{:else}
					Adults can’t message members under 18, unless the teen invites them as a Trusted colleague
					and their parent approves.
				{/if}
			</span>
		</li>
		<li>
			<Flag size={20} strokeWidth={1.5} aria-hidden="true" />
			<span>
				The Community Guidelines apply. No Mature content in messages. Report anything that feels
				wrong.
			</span>
		</li>
		<li>
			<Clock size={20} strokeWidth={1.5} aria-hidden="true" />
			<span>
				Messages are deleted 30 days after both of you delete them, or close your accounts. Reported
				messages are kept as the law requires.
			</span>
		</li>
	</ul>
	<p class="links">
		Read the Messages sections of the <a href="/legal/privacy#direct-messages">Privacy Notice</a>,
		<a href="/legal/terms#direct-messages">Terms</a> and
		<a href="/legal/guidelines#direct-messages">Community Guidelines</a>.
	</p>
	<Checkbox bind:checked={agree} {error}>
		I’ve read how messages work and agree to the Messages rules in the Terms and Community
		Guidelines.
	</Checkbox>
	<div><Button variant="primary" loading={saving} onclick={save}>Continue to Messages</Button></div>
</section>

<style>
	.terms {
		display: grid;
		gap: var(--space-4);
		max-width: var(--max-form);
		padding: var(--space-5) 0 var(--space-7);
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	li {
		display: grid;
		grid-template-columns: 20px 1fr;
		gap: var(--space-3);
		align-items: start;
	}

	.links {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}
</style>
