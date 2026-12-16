<!-- Toast region: polite live region, newest at the bottom; undo toasts carry an Undo action. -->
<script lang="ts">
	import { CircleCheck, CircleAlert, Info, Undo2, X } from '@lucide/svelte';
	import { dismiss, toasts } from './toast.svelte.ts';
</script>

<section class="toaster" aria-label="Notifications" aria-live="polite" aria-relevant="additions">
	{#each toasts as t (t.id)}
		<div class="toast {t.kind}" role={t.kind === 'error' ? 'alert' : 'status'}>
			{#if t.kind === 'success'}<CircleCheck size={20} strokeWidth={1.5} aria-hidden="true" />
			{:else if t.kind === 'error'}<CircleAlert size={20} strokeWidth={1.5} aria-hidden="true" />
			{:else if t.kind === 'undo'}<Undo2 size={20} strokeWidth={1.5} aria-hidden="true" />
			{:else}<Info size={20} strokeWidth={1.5} aria-hidden="true" />{/if}
			<p>{t.message}</p>
			{#if t.kind === 'undo' && t.onundo}
				<button
					type="button"
					class="undo"
					onclick={() => {
						t.onundo?.();
						dismiss(t.id);
					}}
				>
					Undo
				</button>
			{/if}
			<button type="button" class="x" aria-label="Dismiss" onclick={() => dismiss(t.id)}>
				<X size={16} strokeWidth={1.5} />
			</button>
		</div>
	{/each}
</section>

<style>
	.toaster {
		position: fixed;
		right: var(--space-4);
		bottom: calc(var(--space-4) + env(safe-area-inset-bottom));
		left: var(--space-4);
		z-index: var(--z-toast);
		display: grid;
		justify-items: center;
		gap: var(--space-2);
		pointer-events: none;
	}

	@media (width < 768px) {
		.toaster {
			bottom: calc(var(--bottombar-height) + var(--space-3) + env(safe-area-inset-bottom));
		}
	}

	.toast {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: min(100%, 440px);
		min-height: var(--tap);
		padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-card);
		background: var(--raised);
		color: var(--text);
		pointer-events: auto;
	}

	.toast.success :global(svg:first-child) {
		color: var(--text);
	}

	.toast.error :global(svg:first-child) {
		color: var(--danger-text);
	}

	.toast.info :global(svg:first-child),
	.toast.undo :global(svg:first-child) {
		color: var(--text);
	}

	p {
		flex: 1;
		margin: 0;
		font-size: var(--text-secondary);
	}

	.undo,
	.x {
		min-height: var(--tap);
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}

	.undo {
		padding: 0 var(--space-3);
		font-weight: 600;
	}

	.x {
		display: grid;
		place-items: center;
		width: var(--tap);
		color: var(--muted);
	}

	.undo:hover,
	.x:hover {
		background: var(--hover);
	}

	.undo:active,
	.x:active {
		background: var(--pressed);
	}
</style>
