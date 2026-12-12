<!--
  Old browser: one line, "Continue anyway" hides it for this tab. Checks the platform features
  Cleed relies on (dialog, :has(), CSS custom properties, fetch).
-->
<script lang="ts">
	import Button from './Button.svelte';

	let show = $state(false);
	$effect(() => {
		const ok =
			typeof HTMLDialogElement === 'function' &&
			'showModal' in HTMLDialogElement.prototype &&
			typeof CSS !== 'undefined' &&
			CSS.supports('selector(:has(*))') &&
			CSS.supports('color', 'var(--x)') &&
			'fetch' in window;
		show = !ok && sessionStorage.getItem('cleed_old_browser_ok') !== '1';
	});
</script>

{#if show}
	<div class="old" role="note">
		<p>Some features may not work in this browser.</p>
		<Button
			size="sm"
			variant="ghost"
			onclick={() => {
				sessionStorage.setItem('cleed_old_browser_ok', '1');
				show = false;
			}}
		>
			Continue anyway
		</Button>
	</div>
{/if}

<style>
	.old {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: var(--space-2);
		padding: var(--space-1) var(--space-4);
		background: var(--surface);
		font-size: var(--text-caption);
	}

	p {
		margin: 0;
	}
</style>
