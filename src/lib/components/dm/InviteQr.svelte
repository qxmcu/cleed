<!--
  QR code for a Trusted colleague invite link. qrcode-generator (MIT, no dependencies) is loaded
  only when this component mounts, so no other page pays for it. Drawn as one SVG path from the
  module grid (no injected HTML), dark modules on a light square in every theme so phone
  cameras can read it.
-->
<script lang="ts">
	let { url }: { url: string } = $props();

	let path = $state('');
	let size = $state(0);
	let failed = $state(false);

	$effect(() => {
		const value = url;
		let cancelled = false;
		import('qrcode-generator')
			.then(({ default: qrcode }) => {
				if (cancelled) return;
				const qr = qrcode(0, 'M');
				qr.addData(value);
				qr.make();
				const n = qr.getModuleCount();
				let d = '';
				for (let r = 0; r < n; r++)
					for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
				size = n + 8; // 4-module quiet zone on each side
				path = d;
			})
			.catch(() => (failed = true));
		return () => (cancelled = true);
	});
</script>

{#if path}
	<svg
		class="qr"
		viewBox="0 0 {size} {size}"
		role="img"
		aria-label="QR code for the invite link"
		shape-rendering="crispEdges"
	>
		<path d={path} fill="currentColor" />
	</svg>
{:else if !failed}
	<div class="qr placeholder" aria-hidden="true"></div>
{/if}

<style>
	.qr {
		display: block;
		width: 200px;
		height: 200px;
		border-radius: var(--radius-card);
		background: var(--text);
		/* stylelint-disable-next-line declaration-property-value-disallowed-list -- the QR chip is deliberately inverted */
		color: var(--canvas);
	}

	:global([data-theme='paper']) .qr {
		background: var(--canvas);
		color: var(--text);
	}

	@media (prefers-color-scheme: light) {
		:global([data-theme='system']) .qr {
			background: var(--canvas);
			color: var(--text);
		}
	}

	.placeholder {
		background: var(--fill);
	}
</style>
