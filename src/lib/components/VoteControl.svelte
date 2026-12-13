<!--
  Vote control. Variants: up + down, upvote-only. States: neutral, upvoted, downvoted,
  downvote disabled (weekly limit or newcomer post, tooltip), own post (disabled),
  signed out (prompts sign-in). Ask posts need a downvote reason (picked from a menu).
  The server enforces every rule; this only reflects what it returned.
-->
<script lang="ts">
	import { ArrowBigUp, ArrowBigDown } from '@lucide/svelte';
	import { ASK_DOWNVOTE_REASONS } from '#lib/shared/catalog.ts';
	import Tooltip from './Tooltip.svelte';

	type Vote = -1 | 0 | 1;
	type Props = {
		score: number;
		vote?: Vote;
		upOnly?: boolean;
		own?: boolean;
		signedIn?: boolean;
		downvoteBlocked?: string | null;
		needsReason?: boolean;
		signInHref?: string;
		orientation?: 'vertical' | 'horizontal';
		onvote?: (vote: Vote, reason?: string) => void;
	};
	let {
		score,
		vote = 0,
		upOnly = false,
		own = false,
		signedIn = true,
		downvoteBlocked = null,
		needsReason = false,
		signInHref = '/signin',
		orientation = 'vertical',
		onvote
	}: Props = $props();

	let reasonsOpen = $state(false);
	const ownTip = 'You can’t vote on your own post.';

	function up() {
		onvote?.(vote === 1 ? 0 : 1);
	}
	function down() {
		if (vote === -1) return onvote?.(0);
		if (needsReason) {
			reasonsOpen = !reasonsOpen;
			return;
		}
		onvote?.(-1);
	}
</script>

<div class="vote {orientation}" class:up={vote === 1} class:down={vote === -1}>
	{#if !signedIn}
		<a class="btn" href={signInHref} aria-label="Sign in to vote">
			<ArrowBigUp size={20} strokeWidth={1.5} />
		</a>
	{:else if own}
		<Tooltip text={ownTip}>
			<button type="button" class="btn" disabled aria-label="Upvote (your post)">
				<ArrowBigUp size={20} strokeWidth={1.5} />
			</button>
		</Tooltip>
	{:else}
		<button
			type="button"
			class="btn upbtn"
			aria-label="Upvote"
			aria-pressed={vote === 1}
			onclick={up}
		>
			<ArrowBigUp size={20} strokeWidth={1.5} />
		</button>
	{/if}

	<span class="score" aria-live="polite" aria-label="Score {score}">{score}</span>

	{#if !upOnly}
		{#if !signedIn}
			<a class="btn" href={signInHref} aria-label="Sign in to vote">
				<ArrowBigDown size={20} strokeWidth={1.5} />
			</a>
		{:else if own || downvoteBlocked}
			<Tooltip text={own ? ownTip : (downvoteBlocked ?? '')}>
				<button type="button" class="btn" disabled aria-label="Downvote unavailable">
					<ArrowBigDown size={20} strokeWidth={1.5} />
				</button>
			</Tooltip>
		{:else}
			<span class="down-wrap">
				<button
					type="button"
					class="btn downbtn"
					aria-label="Downvote"
					aria-pressed={vote === -1}
					aria-haspopup={needsReason ? 'menu' : undefined}
					aria-expanded={needsReason ? reasonsOpen : undefined}
					onclick={down}
				>
					<ArrowBigDown size={20} strokeWidth={1.5} />
				</button>
				{#if reasonsOpen}
					<div class="reasons" role="menu" aria-label="Why downvote?">
						<p class="reasons-title">Why downvote?</p>
						{#each ASK_DOWNVOTE_REASONS as r (r.id)}
							<button
								type="button"
								role="menuitem"
								onclick={() => {
									reasonsOpen = false;
									onvote?.(-1, r.id);
								}}
							>
								{r.label}
							</button>
						{/each}
					</div>
				{/if}
			</span>
		{/if}
	{/if}
</div>

<style>
	.vote {
		display: inline-flex;
		align-items: center;
		gap: 0;
		color: var(--muted);
	}

	.vertical {
		flex-direction: column;
	}

	.btn {
		display: grid;
		place-items: center;
		width: var(--tap);
		height: var(--tap);
		padding: 0;
		border: 0;
		border-radius: var(--radius-button);
		background: transparent;
		color: inherit;
		cursor: pointer;
	}

	.btn:hover:not(:disabled) {
		background: var(--hover);
		color: var(--paper);
	}

	.btn:active:not(:disabled) {
		background: var(--pressed);
	}

	.btn:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.score {
		min-width: 2ch;
		color: var(--paper);
		font-size: var(--text-secondary);
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		text-align: center;
	}

	.up .upbtn {
		background: var(--selected);
		color: var(--terracotta-text);
	}

	.up .score {
		color: var(--terracotta-text);
	}

	.down .downbtn {
		background: var(--selected);
		color: var(--dusty-blue-text);
	}

	.down .score {
		color: var(--dusty-blue-text);
	}

	.down-wrap {
		position: relative;
	}

	.reasons {
		position: absolute;
		top: 100%;
		left: 0;
		z-index: var(--z-menu);
		display: grid;
		width: 220px;
		padding: var(--space-1);
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	.reasons-title {
		margin: var(--space-2) var(--space-3);
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.reasons button {
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-input);
		background: transparent;
		color: var(--paper);
		text-align: left;
		cursor: pointer;
	}

	.reasons button:hover {
		background: var(--hover);
	}

	.reasons button:active {
		background: var(--pressed);
	}
</style>
