<!--
  Tooltip: shows on hover and on keyboard focus of the trigger, hides on Escape.
  The trigger gets aria-describedby so screen readers hear the text.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = { text: string; children: Snippet; placement?: 'top' | 'bottom' };
	const uid = $props.id();
	let { text, children, placement = 'top' }: Props = $props();
	const id = `tip-${uid}`;
	let open = $state(false);
</script>

<span
	class="tip-wrap"
	role="presentation"
	onmouseenter={() => (open = true)}
	onmouseleave={() => (open = false)}
	onfocusin={() => (open = true)}
	onfocusout={() => (open = false)}
	onkeydown={(e) => {
		if (e.key === 'Escape') open = false;
	}}
	aria-describedby={id}
>
	{@render children()}
	<span {id} role="tooltip" class="tip {placement}" class:open>{text}</span>
</span>

<style>
	.tip-wrap {
		position: relative;
		display: inline-flex;
	}

	.tip {
		position: absolute;
		left: 50%;
		z-index: var(--z-menu);
		width: max-content;
		max-width: 240px;
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-input);
		background: var(--raised);
		color: var(--text);
		font-size: var(--text-caption);
		font-weight: 400;
		line-height: 1.4;
		white-space: normal;
		text-align: left;
		pointer-events: none;
		display: none;
		transform: translateX(-50%);
	}

	.tip.top {
		bottom: calc(100% + var(--space-2));
	}

	.tip.bottom {
		top: calc(100% + var(--space-2));
	}

	.tip.open {
		display: block;
	}
</style>
