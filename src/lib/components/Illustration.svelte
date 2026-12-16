<!--
  Spot illustrations: the spec's launch set of 16. These are PLACEHOLDERS built from shared
  cut-paper shapes (uneven polygons, 2–4 palette colours, ink strokes) so screens can ship;
  final artwork replaces each scene under the same name. Decorative: empty alt by default.
-->
<script lang="ts">
	export type IllustrationName =
		| 'hero'
		| 'import'
		| 'post'
		| 'feedback'
		| 'empty-feed'
		| 'empty-builds'
		| 'empty-notifications'
		| 'no-results'
		| 'not-found'
		| 'server-error'
		| 'rate-limited'
		| 'welcome'
		| 'teen-waiting'
		| 'suspended'
		| 'ship-friday'
		| 'glass-box';

	type Props = { name: IllustrationName; size?: 'sm' | 'md' | 'lg'; label?: string };
	let { name, size = 'md', label }: Props = $props();
</script>

<svg
	class="ill {size}"
	viewBox="0 0 240 180"
	role={label ? 'img' : undefined}
	aria-label={label}
	aria-hidden={label ? undefined : 'true'}
	data-illustration={name}
	data-placeholder="true"
>
	<!-- torn paper ground -->
	<polygon
		class="s"
		points="14,40 40,30 70,36 102,26 138,33 170,24 204,32 228,44 222,78 230,112 220,146 196,156 160,150 126,158 92,150 58,157 26,148 16,118 10,84"
	/>
	{#if name === 'hero'}
		<polygon class="o" points="60,120 80,70 130,62 150,110 112,138" />
		<polygon class="v" points="120,120 150,82 190,96 178,138" />
		<polygon class="t" points="104,40 112,60 134,60 116,72 124,94 104,80 84,94 92,72 74,60 96,60" />
		<path class="ink" d="M150,40 C170,48 176,60 166,74" />
	{:else if name === 'import'}
		<rect class="c" x="40" y="96" width="150" height="46" />
		<rect class="o" x="52" y="66" width="34" height="30" />
		<rect class="v" x="94" y="60" width="34" height="36" />
		<rect class="b" x="136" y="70" width="34" height="26" />
		<path class="ink" d="M30,52 C70,40 120,44 196,56" />
	{:else if name === 'post'}
		<path
			class="b"
			d="M20,128 C60,108 90,140 130,122 C170,104 200,130 224,118 L224,150 L20,150 Z"
		/>
		<polygon class="p" points="86,112 160,112 146,126 98,126" />
		<polygon class="t" points="120,58 120,108 152,104" />
		<path class="ink" d="M120,56 L120,114" />
	{:else if name === 'feedback'}
		<rect class="c" x="30" y="112" width="180" height="14" />
		<polygon class="o" points="46,92 92,84 104,104 58,112" />
		<polygon class="p" points="104,86 136,80 140,100 108,104" />
		<polygon class="v" points="146,84 194,90 184,110 140,104" />
	{:else if name === 'empty-feed'}
		<rect class="b" x="70" y="46" width="70" height="66" />
		<path class="ink" d="M105,46 L105,112 M70,79 L140,79" />
		<rect class="c" x="150" y="112" width="28" height="30" />
		<path
			class="v"
			d="M164,112 C156,92 150,88 140,86 C152,84 160,92 164,104 C166,90 174,84 186,84 C176,90 168,98 164,112 Z"
		/>
	{:else if name === 'empty-builds'}
		<rect class="c" x="34" y="104" width="172" height="12" />
		<path class="ink" d="M48,116 L48,150 M192,116 L192,150" />
		<polygon class="o" points="62,92 80,80 92,98" />
		<rect class="v" x="110" y="86" width="20" height="18" />
		<circle class="t" cx="160" cy="94" r="10" />
	{:else if name === 'empty-notifications'}
		<path class="ink" d="M24,120 C80,96 150,96 220,112" />
		<ellipse class="b" cx="122" cy="88" rx="30" ry="20" />
		<circle class="b" cx="146" cy="74" r="12" />
		<polygon class="o" points="156,74 168,78 156,80" />
		<path class="ink" d="M140,72 C143,70 146,70 149,72" />
	{:else if name === 'no-results'}
		<rect class="p" x="56" y="44" width="96" height="104" />
		<circle class="b" cx="142" cy="84" r="28" />
		<path class="ink" d="M162,104 L192,134" />
		<path class="v" d="M96,104 C100,90 112,86 122,88 C116,98 108,104 96,104 Z" />
	{:else if name === 'not-found'}
		<polygon class="t" points="150,30 182,62 150,96 118,62" />
		<path class="ink" d="M150,30 L150,96 M118,62 L182,62" />
		<path class="ink" d="M150,96 C130,120 100,110 70,138 C60,146 50,150 40,152" />
		<polygon class="o" points="104,114 112,108 114,118" />
	{:else if name === 'server-error'}
		<polygon class="c" points="46,50 112,44 118,90 104,140 40,136" />
		<polygon class="o" points="126,46 196,54 200,132 132,140 120,96" />
		<rect class="p" x="98" y="80" width="46" height="14" transform="rotate(-18 121 87)" />
	{:else if name === 'rate-limited'}
		<polygon class="o" points="90,40 150,40 120,90" />
		<polygon class="t" points="120,90 150,140 90,140" />
		<path class="ink" d="M84,40 L156,40 M84,140 L156,140" />
	{:else if name === 'welcome'}
		<rect class="c" x="86" y="40" width="64" height="104" />
		<polygon class="o" points="150,40 150,144 210,154 200,48" />
		<circle class="ink-dot" cx="98" cy="94" r="3" />
	{:else if name === 'teen-waiting'}
		<path class="ink" d="M168,40 L168,140 M168,40 C180,40 186,46 186,54" />
		<polygon class="o" points="178,54 194,54 190,66 182,66" />
		<rect class="c" x="52" y="118" width="90" height="8" />
		<circle class="b" cx="96" cy="88" r="10" />
		<rect class="b" x="88" y="98" width="16" height="22" />
	{:else if name === 'suspended'}
		<rect class="c" x="30" y="80" width="180" height="56" />
		<path class="ink" d="M60,80 L60,136 M90,80 L90,136 M150,80 L150,136 M180,80 L180,136" />
		<rect class="o" x="104" y="94" width="32" height="42" />
		<path class="v" d="M120,150 C118,160 100,166 80,172 L160,172 C140,166 122,160 120,150 Z" />
	{:else if name === 'ship-friday'}
		<polygon class="c" points="50,140 60,96 70,140" />
		<polygon class="o" points="90,140 100,96 110,140" />
		<polygon class="t" points="140,96 152,46 164,96" />
		<polygon class="o" points="146,108 152,124 158,108" />
		<polygon class="v" points="180,140 190,96 200,140" />
	{:else if name === 'glass-box'}
		<polygon class="c" points="60,90 120,46 180,90" />
		<rect class="o" x="70" y="90" width="50" height="56" />
		<rect class="glass" x="120" y="90" width="50" height="56" />
		<circle class="b" cx="146" cy="110" r="7" />
		<rect class="b" x="140" y="118" width="12" height="20" />
	{/if}
</svg>

<style>
	.ill {
		display: block;
		width: 100%;
		height: auto;
	}

	.sm {
		max-width: 120px;
	}

	.md {
		max-width: 200px;
	}

	.lg {
		max-width: 360px;
	}

	.s {
		fill: var(--surface);
	}

	.t {
		fill: var(--accent);
	}

	.o {
		fill: var(--tone-ochre);
	}

	.v {
		fill: var(--tone-olive);
	}

	.b {
		fill: var(--tone-blue);
	}

	.c {
		fill: var(--tone-clay);
	}

	.p {
		fill: var(--text);
	}

	.glass {
		fill: var(--selected);
	}

	.ink {
		fill: none;
		stroke: var(--text);
		stroke-width: 2;
		stroke-linecap: round;
		opacity: 0.8;
	}

	.ink-dot {
		fill: var(--text);
	}
</style>
