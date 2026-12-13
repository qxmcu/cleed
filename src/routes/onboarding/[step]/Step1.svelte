<!-- Step 1, About you: birth month and year, handle, display name, Terms and the consent notice
     (Legal checkpoints 1–3). Nothing is stored until this passes. -->
<script lang="ts">
	import { untrack } from 'svelte';
	import Button from '#lib/components/Button.svelte';
	import TextField from '#lib/components/TextField.svelte';
	import Select from '#lib/components/Select.svelte';
	import Checkbox from '#lib/components/Checkbox.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import { api } from '#lib/client/api.ts';
	import { handleProblem } from '#lib/shared/handle.ts';
	import { ageBand, ageFromBirthYm } from '#lib/shared/age.ts';
	import { submitStep } from './steps.ts';

	const PROVIDER_NAMES: Record<string, string> = {
		github: 'GitHub',
		google: 'Google',
		discord: 'Discord',
		gitlab: 'GitLab'
	};

	type Props = {
		prefill: { handle: string; displayName: string };
		emailMatch?: { existing: string; current: string } | null;
	};
	let { prefill, emailMatch = null }: Props = $props();

	const MONTHS = [
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December'
	];
	const thisYear = new Date().getFullYear();
	const months = [
		{ value: '', label: 'Month' },
		...MONTHS.map((m, i) => ({ value: String(i + 1).padStart(2, '0'), label: m }))
	];
	const years = [
		{ value: '', label: 'Year' },
		...Array.from({ length: 100 }, (_, i) => String(thisYear - i)).map((y) => ({
			value: y,
			label: y
		}))
	];

	let month = $state('');
	let year = $state('');
	let realDob = $state(false);
	let handle = $state(untrack(() => prefill.handle));
	let displayName = $state(untrack(() => prefill.displayName));
	let parentEmail = $state('');
	let terms = $state(false);
	let privacy = $state(false);
	let busy = $state(false);
	let errors = $state<Record<string, string>>({});
	let refusal = $state<{ code: string; message: string } | null>(null);
	let handleStatus = $state<'idle' | 'checking' | 'available' | 'taken'>('idle');

	// 14–17: the teen path asks for a parent or guardian's email (Teen path and consent).
	const teen = $derived(
		!!month &&
			!!year &&
			ageBand(ageFromBirthYm({ year: Number(year), month: Number(month) })) === '14-17'
	);

	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => {
		const h = handle.trim();
		clearTimeout(timer);
		const problem = handleProblem(h);
		if (!h) return void (handleStatus = 'idle');
		if (problem === 'format') return void (handleStatus = 'idle');
		handleStatus = 'checking';
		timer = setTimeout(async () => {
			const res = await api<{ available: boolean }>(`/handles/check?h=${encodeURIComponent(h)}`);
			if (h === handle.trim()) handleStatus = res.ok && res.data.available ? 'available' : 'taken';
		}, 350);
	});

	const handleHint = $derived(
		handleStatus === 'checking'
			? 'Checking…'
			: handleStatus === 'available'
				? `@${handle.trim()} is available`
				: '3–20 letters, numbers or underscores'
	);
	const handleError = $derived(
		errors.handle ??
			(handleStatus === 'taken'
				? 'That handle is taken.'
				: handle.trim() && handleProblem(handle.trim()) === 'format'
					? 'Handles are 3–20 letters, numbers or underscores.'
					: undefined)
	);

	const FIELD: Record<string, string> = {
		birth_ym: 'dob',
		age_declaration_required: 'realDob',
		handle_format: 'handle',
		handle_taken: 'handle',
		display_name_required: 'displayName',
		display_name_too_long: 'displayName',
		parent_email: 'parentEmail',
		parent_email_same: 'parentEmail',
		terms_required: 'terms',
		privacy_required: 'privacy'
	};

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		errors = {};
		const local: Record<string, string> = {};
		if (!month || !year) local.dob = 'Pick your birth month and year.';
		if (!realDob) local.realDob = 'Confirm this is your real date of birth.';
		if (!displayName.trim()) local.displayName = 'Add a display name.';
		if (teen && !parentEmail.trim()) local.parentEmail = "Add your parent or guardian's email.";
		if (!terms) local.terms = 'Agree to the Terms of Service to continue.';
		if (!privacy) local.privacy = 'Consent to the data use described to continue.';
		if (Object.keys(local).length) return void (errors = local);
		busy = true;
		const res = await submitStep(1, {
			birthYm: `${year}-${month}`,
			handle: handle.trim(),
			displayName,
			terms,
			privacy,
			realDob,
			...(teen ? { parentEmail: parentEmail.trim() } : {})
		});
		busy = false;
		if (res.ok) return;
		if (res.code === 'under_14' || res.code === 'teen_closed')
			return void (refusal = { code: res.code, message: res.message });
		if (res.code === 'pending_expired')
			return void (refusal = { code: res.code, message: res.message });
		errors = { [FIELD[res.code] ?? 'form']: res.message };
	}
</script>

{#if refusal}
	<EmptyState
		illustration={refusal.code === 'pending_expired' ? 'rate-limited' : 'teen-waiting'}
		title={refusal.code === 'under_14'
			? 'Cleed is for ages 14+'
			: refusal.code === 'teen_closed'
				? 'Not yet'
				: 'Sign in again'}
		text={refusal.message}
	>
		{#snippet action()}
			<Button variant="secondary" href={refusal?.code === 'pending_expired' ? '/signin' : '/'}>
				{refusal?.code === 'pending_expired' ? 'Sign in' : 'Continue reading'}
			</Button>
		{/snippet}
	</EmptyState>
{:else}
	<form onsubmit={submit} novalidate>
		{#if emailMatch}
			<p class="note match" role="note">
				A Cleed account already uses this email with {PROVIDER_NAMES[emailMatch.existing] ??
					emailMatch.existing}. Continuing creates a separate account. To keep one account,
				<a href="/signin">
					sign in with {PROVIDER_NAMES[emailMatch.existing] ?? emailMatch.existing}
				</a>
				and link {PROVIDER_NAMES[emailMatch.current] ?? emailMatch.current} in Settings › Sign-in methods.
			</p>
		{/if}
		<fieldset class="dob">
			<legend>Date of birth</legend>
			<p class="note">
				Only the birth month and year are collected and stored, to work out the age band.
			</p>
			<div class="pair">
				<Select
					label="Birth month"
					hideLabel
					options={months}
					bind:value={month}
					error={errors.dob}
				/>
				<Select label="Birth year" hideLabel options={years} bind:value={year} />
			</div>
			<Checkbox bind:checked={realDob} required error={errors.realDob}>
				This is my real date of birth
			</Checkbox>
		</fieldset>

		{#if teen}
			<TextField
				label="Parent or guardian's email"
				kind="email"
				bind:value={parentEmail}
				maxlength={254}
				required
				hint="Under-18 accounts need a parent or guardian's approval. We'll email them a link."
				error={errors.parentEmail}
			/>
		{/if}

		<TextField
			label="Handle"
			bind:value={handle}
			maxlength={20}
			required
			hint={handleHint}
			error={handleError}
		/>
		<TextField
			label="Display name"
			bind:value={displayName}
			maxlength={50}
			required
			error={errors.displayName}
		/>

		<section class="legal" aria-labelledby="terms-h">
			<h2 id="terms-h">Terms of Service</h2>
			<ul class="summary">
				<li>You must be 14 or older and give your real age.</li>
				<li>You own what you post; Cleed may show it on Cleed.</li>
				<li>Only post what you have the right to share, and nothing illegal.</li>
				<li>Cleed can remove content and close accounts that break the rules.</li>
				<li>Indian law applies; you'll get notice before the terms change.</li>
			</ul>
			<Checkbox bind:checked={terms} required error={errors.terms}>
				I agree to the <a href="/legal/terms" target="_blank" rel="noopener">
					Terms of Service (v1.0)
				</a>
			</Checkbox>
		</section>

		<section class="legal" aria-labelledby="notice-h">
			<h2 id="notice-h">Consent notice</h2>
			<p>Cleed keeps this data to run your account, show your posts and keep Cleed safe:</p>
			<ul>
				<li>Your sign-in provider ID and email</li>
				<li>Your handle, avatar and birth month and year</li>
				<li>What you post, your votes and your interests</li>
				<li>Work and education history, if you add it</li>
				<li>Security logs (sign-ins and devices)</li>
			</ul>
			<p>
				You can withdraw consent by deleting your account in Settings. You can ask to see, correct
				or erase your data, and complain to the Data Protection Board of India. Details are in the
				<a href="/legal/privacy" target="_blank" rel="noopener">Privacy Notice</a>.
			</p>
			<Checkbox bind:checked={privacy} required error={errors.privacy}>
				I consent to Cleed using this data for these purposes
			</Checkbox>
		</section>

		{#if errors.form}<p class="form-error" role="alert">{errors.form}</p>{/if}
		<Button type="submit" variant="primary" full loading={busy} needsNetwork>Continue</Button>
	</form>
{/if}

<style>
	form {
		display: grid;
		gap: var(--space-5);
	}

	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--space-3);
	}

	legend,
	h2 {
		font-weight: 600;
		font-size: var(--text-body);
		margin: 0 0 var(--space-2);
		font-family: var(--font-body);
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
	}

	.note,
	.legal p,
	.legal li {
		color: var(--muted);
		font-size: var(--text-secondary);
		margin: 0;
	}

	.legal {
		background: var(--surface);
		border-radius: var(--radius-card);
		padding: var(--space-4);
		display: grid;
		gap: var(--space-3);
	}

	.legal ul {
		margin: 0;
		padding-left: var(--space-5);
		display: grid;
		gap: var(--space-1);
	}

	.legal a {
		color: var(--terracotta-text);
	}

	.form-error {
		color: var(--terracotta-text);
		margin: 0;
	}
</style>
