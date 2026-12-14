<!--
  The maintainer's UPI QR, drawn from shared/support.ts: dark modules on a light tile in both
  themes (QR scanners need dark-on-light), with a quiet zone and rounded corners.
-->
<script lang="ts">
	import { UPI_QR } from '#lib/shared/support.ts';

	const pad = 3;
	const box = UPI_QR.size + pad * 2;
</script>

<svg
	class="qr"
	viewBox="0 0 {box} {box}"
	role="img"
	aria-label="QR code for UPI payment to the maintainer"
	shape-rendering="crispEdges"
>
	<rect class="tile" width={box} height={box} rx="2.5" />
	<path class="modules" transform="translate({pad} {pad})" d={UPI_QR.path} />
</svg>

<style>
	.qr {
		display: block;
		width: min(100%, 240px);
		height: auto;
	}

	.tile {
		fill: var(--qr-light);
	}

	.modules {
		fill: var(--qr-dark);
	}
</style>
