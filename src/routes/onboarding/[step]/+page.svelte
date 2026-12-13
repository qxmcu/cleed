<script lang="ts">
	import ProgressBar from '#lib/components/ProgressBar.svelte';
	import Step1 from './Step1.svelte';
	import Step2 from './Step2.svelte';
	import Step3 from './Step3.svelte';
	import Step4 from './Step4.svelte';
	import Step5 from './Step5.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const TITLES = ['About you', 'Preferences', 'Your builds', 'Follow people', 'First post'];
</script>

<svelte:head>
	<title>{TITLES[data.step - 1]} · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="onboarding">
	<ProgressBar step={data.step} total={5} />
	<h1>{TITLES[data.step - 1]}</h1>
	{#key data.step}
		{#if data.view === 'about'}
			<Step1 prefill={data.prefill} emailMatch={data.emailMatch} />
		{:else if data.view === 'prefs'}
			<Step2 {...data} />
		{:else if data.view === 'builds'}
			<Step3 {...data} />
		{:else if data.view === 'follow'}
			<Step4 people={data.people} communities={data.communities} />
		{:else if data.view === 'first'}
			<Step5 builds={data.builds} needsAck={data.needsAck} humanCheck={data.humanCheck} />
		{/if}
	{/key}
</div>

<style>
	.onboarding {
		max-width: var(--max-form);
		margin: 0 auto;
		padding: var(--space-5) var(--space-4) var(--space-7);
		display: grid;
		gap: var(--space-5);
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		line-height: var(--leading-heading);
		margin: 0;
	}
</style>
