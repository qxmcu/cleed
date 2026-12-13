<!-- First-post human check (fail-open). Renders the Turnstile widget, which stays invisible
     unless it needs an interaction, and a calm note when an ad blocker stops it loading. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { startHumanCheck, type CheckState, type TurnstileConfig } from '#lib/client/turnstile.ts';

	let { config }: { config: TurnstileConfig } = $props();
	let el: HTMLDivElement;
	let state = $state<CheckState>('loading');
	let check: ReturnType<typeof startHumanCheck> | null = null;

	onMount(() => {
		check = startHumanCheck(config, el, (s) => (state = s));
		return () => check?.destroy();
	});

	/** Token for the submit, or null (the post still goes through, held for review). */
	export function token(): Promise<string | null> {
		return check ? check.token() : Promise.resolve(null);
	}

	export function refresh() {
		check?.refresh();
	}
</script>

<div class="widget" bind:this={el}></div>
{#if state === 'blocked'}
	<p class="note" role="status">
		Your ad blocker is blocking our human check. It still works, but allowing
		challenges.cloudflare.com helps.
	</p>
{/if}

<style>
	.widget:empty {
		display: none;
	}

	.note {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-secondary);
	}
</style>
