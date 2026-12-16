<!--
  A community's own flair (post or user flair): a tonal pill with a coloured dot in one of the
  shared accents. Display only; pickers use CommunityFlairPicker.
-->
<script lang="ts">
	import type { CommunityFlair } from '#lib/shared/communities.ts';

	type Props = { flair: CommunityFlair; small?: boolean };
	let { flair, small = false }: Props = $props();
</script>

<span class="chip c-{flair.color}" class:small>
	<span class="dot" aria-hidden="true"></span>{flair.name}
</span>

<style>
	.chip {
		--dot: var(--muted);

		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 26px;
		padding: 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		color: var(--text);
		font-size: var(--text-caption);
		font-weight: 500;
		white-space: nowrap;
	}

	.small {
		min-height: 20px;
		padding: 0 var(--space-2);
		gap: var(--space-1);
		font-size: 11px;
	}

	.dot {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--dot);
	}

	.c-terracotta {
		--dot: var(--accent);
	}

	.c-ochre {
		--dot: var(--tone-ochre);
	}

	.c-olive {
		--dot: var(--tone-olive);
	}

	.c-dusty-blue {
		--dot: var(--tone-blue);
	}

	.c-clay {
		--dot: var(--tone-clay);
	}
</style>
