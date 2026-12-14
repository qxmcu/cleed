<!--
  Cut-paper scenes for the landing page feature story. Each scene is a few flat shapes that
  fly in and settle when `on` is set, while its ink strokes draw themselves; settled pieces
  then drift slowly. Decorative only (aria-hidden): the words live in the chapter beside it.
  No style attributes (the page CSP forbids them): stagger and motion come from classes.
-->
<script lang="ts" module>
	export type SceneName =
		| 'portfolio'
		| 'feedback'
		| 'devlogs'
		| 'discover'
		| 'groups'
		| 'reposts'
		| 'ship-friday'
		| 'communities'
		| 'feeds'
		| 'news'
		| 'messages'
		| 'notifications';
</script>

<script lang="ts">
	type Props = { name: SceneName; on?: boolean };
	let { name, on = false }: Props = $props();
</script>

<svg class="scene" class:on viewBox="0 0 400 320" aria-hidden="true" data-scene={name}>
	<polygon
		class="ground"
		points="18,52 60,36 110,46 160,30 214,42 262,28 318,40 380,58 372,120 386,182 370,250 380,292 320,300 262,290 200,302 140,292 80,300 28,288 36,224 16,160 30,104"
	/>
	{#if name === 'portfolio'}
		<rect class="pc raised" x="78" y="48" width="244" height="228" rx="6" />
		<polygon class="pc clay" points="78,54 322,48 322,92 260,86 200,96 140,84 78,92" />
		<circle class="pc ochre bob" cx="128" cy="118" r="28" />
		<rect class="pc paper-soft" x="170" y="106" width="112" height="11" rx="3" />
		<rect class="pc muted-fill" x="170" y="126" width="72" height="8" rx="3" />
		<rect class="pc olive" x="98" y="170" width="62" height="70" rx="4" />
		<rect class="pc blue" x="169" y="170" width="62" height="70" rx="4" />
		<rect class="pc terracotta" x="240" y="170" width="62" height="70" rx="4" />
		<polygon
			class="pc ochre bob slow"
			points="330,30 338,50 360,50 342,62 350,84 330,70 310,84 318,62 300,50 322,50"
		/>
		<path class="ink" pathLength="1" d="M96,258 C150,248 210,268 300,252" />
	{:else if name === 'feedback'}
		<rect class="pc raised" x="64" y="40" width="272" height="244" rx="6" />
		<rect class="pc muted-fill" x="88" y="78" width="44" height="10" rx="3" />
		<rect class="pc muted-fill" x="88" y="118" width="44" height="10" rx="3" />
		<rect class="pc muted-fill" x="88" y="158" width="44" height="10" rx="3" />
		<rect class="pc muted-fill" x="88" y="198" width="44" height="10" rx="3" />
		<rect class="bar terracotta" x="146" y="74" width="160" height="18" rx="4" />
		<rect class="bar ochre" x="146" y="114" width="124" height="18" rx="4" />
		<rect class="bar olive" x="146" y="154" width="172" height="18" rx="4" />
		<rect class="bar blue" x="146" y="194" width="104" height="18" rx="4" />
		<rect class="pc olive" x="88" y="236" width="104" height="30" rx="15" />
		<path class="ink" pathLength="1" d="M104,251 L114,260 L132,242" />
		<polygon class="pc clay bob" points="300,14 372,22 366,70 334,66 316,84 318,64 296,60" />
	{:else if name === 'devlogs'}
		<path
			class="ink thick"
			pathLength="1"
			d="M110,30 C96,90 124,150 108,210 C100,250 112,280 110,300"
		/>
		<circle class="pc ochre" cx="108" cy="72" r="12" />
		<circle class="pc terracotta" cx="112" cy="152" r="12" />
		<circle class="pc olive" cx="106" cy="232" r="12" />
		<rect class="pc raised" x="142" y="50" width="200" height="46" rx="6" />
		<rect class="pc raised" x="142" y="130" width="200" height="46" rx="6" />
		<rect class="pc raised" x="142" y="210" width="200" height="46" rx="6" />
		<rect class="pc paper-soft" x="158" y="66" width="120" height="9" rx="3" />
		<rect class="pc paper-soft" x="158" y="146" width="92" height="9" rx="3" />
		<rect class="pc paper-soft" x="158" y="226" width="140" height="9" rx="3" />
		<rect class="pc blue bob" x="300" y="20" width="56" height="40" rx="4" />
	{:else if name === 'discover'}
		<rect class="pc raised" x="56" y="44" width="288" height="66" rx="6" />
		<rect class="pc raised" x="56" y="124" width="288" height="66" rx="6" />
		<rect class="pc raised" x="56" y="204" width="288" height="66" rx="6" />
		<rect class="pc terracotta" x="72" y="57" width="40" height="40" rx="8" />
		<rect class="pc olive" x="72" y="137" width="40" height="40" rx="8" />
		<rect class="pc blue" x="72" y="217" width="40" height="40" rx="8" />
		<rect class="bar paper-soft" x="126" y="64" width="130" height="10" rx="3" />
		<rect class="bar paper-soft" x="126" y="144" width="104" height="10" rx="3" />
		<rect class="bar paper-soft" x="126" y="224" width="118" height="10" rx="3" />
		<rect class="pc muted-fill" x="126" y="82" width="84" height="7" rx="3" />
		<rect class="pc muted-fill" x="126" y="162" width="70" height="7" rx="3" />
		<rect class="pc muted-fill" x="126" y="242" width="92" height="7" rx="3" />
		<polygon class="pc ochre bob" points="304,66 318,86 290,86" />
		<polygon class="pc ochre bob slow" points="304,146 318,166 290,166" />
		<polygon class="pc ochre bob" points="304,226 318,246 290,246" />
		<polygon
			class="pc clay bob slow"
			points="350,12 357,30 376,30 361,41 367,59 350,48 333,59 339,41 324,30 343,30"
		/>
		<path class="ink" pathLength="1" d="M40,290 C120,276 260,300 360,284" />
	{:else if name === 'groups'}
		<rect class="pc raised" x="60" y="54" width="210" height="52" rx="20" />
		<rect class="pc olive" x="130" y="122" width="210" height="52" rx="20" />
		<rect class="pc raised" x="60" y="190" width="170" height="52" rx="20" />
		<rect class="pc paper-soft" x="82" y="74" width="140" height="9" rx="3" />
		<rect class="pc paper-soft" x="152" y="142" width="150" height="9" rx="3" />
		<rect class="pc paper-soft" x="82" y="210" width="104" height="9" rx="3" />
		<circle class="pc terracotta" cx="140" cy="276" r="18" />
		<circle class="pc ochre" cx="168" cy="276" r="18" />
		<circle class="pc blue" cx="196" cy="276" r="18" />
		<circle class="pc clay" cx="224" cy="276" r="18" />
		<circle class="pc paper-soft bob" cx="300" cy="66" r="16" />
		<polygon class="pc ochre bob slow" points="296,212 330,200 344,232 310,246" />
		<path class="ink" pathLength="1" d="M252,276 C290,276 320,262 340,240" />
	{:else if name === 'reposts'}
		<polygon class="pc raised" points="70,70 260,50 276,190 86,212" />
		<rect class="pc clay" x="120" y="110" width="220" height="170" rx="6" />
		<rect class="pc ink-fill" x="140" y="130" width="140" height="10" rx="3" />
		<rect class="pc raised" x="140" y="156" width="180" height="104" rx="6" />
		<rect class="pc paper-soft" x="156" y="172" width="110" height="9" rx="3" />
		<rect class="pc muted-fill" x="156" y="190" width="140" height="7" rx="3" />
		<rect class="pc ochre" x="156" y="210" width="48" height="36" rx="4" />
		<path
			class="ink thick"
			pathLength="1"
			d="M300,40 C350,40 366,90 340,108 M340,108 L352,92 M340,108 L322,100"
		/>
		<path class="ink" pathLength="1" d="M60,250 C70,280 100,294 120,290" />
		<circle class="pc terracotta bob" cx="80" cy="40" r="14" />
	{:else if name === 'ship-friday'}
		<rect class="pc olive" x="104" y="186" width="64" height="94" rx="3" />
		<rect class="pc terracotta" x="168" y="150" width="64" height="130" rx="3" />
		<rect class="pc blue" x="232" y="212" width="64" height="68" rx="3" />
		<polygon
			class="pc ochre bob"
			points="200,52 212,86 248,86 219,106 230,140 200,120 170,140 181,106 152,86 188,86"
		/>
		<polygon class="pc clay bob slow" points="70,80 90,70 96,92" />
		<polygon class="pc ochre bob" points="320,70 342,78 330,96" />
		<rect class="pc paper-soft bob slow" x="300" y="130" width="14" height="14" rx="2" />
		<rect class="pc terracotta bob" x="76" y="140" width="12" height="12" rx="2" />
		<path class="ink" pathLength="1" d="M110,60 C140,30 170,34 182,52" />
		<path class="ink" pathLength="1" d="M290,60 C262,30 232,34 220,52" />
	{:else if name === 'communities'}
		<circle class="pc ochre" cx="150" cy="160" r="56" />
		<circle class="pc olive" cx="250" cy="146" r="48" />
		<circle class="pc blue" cx="206" cy="226" r="46" />
		<circle class="pc paper-soft bob" cx="150" cy="150" r="12" />
		<circle class="pc paper-soft bob slow" cx="250" cy="138" r="11" />
		<circle class="pc paper-soft bob" cx="206" cy="220" r="11" />
		<polygon class="pc clay bob" points="52,46 140,40 136,88 98,86 76,108 80,86 56,84" />
		<polygon
			class="pc raised bob slow"
			points="260,34 352,44 346,92 312,90 300,110 296,88 264,84"
		/>
		<rect class="pc terracotta bob" x="72" y="236" width="66" height="22" rx="11" />
		<rect class="pc ochre bob slow" x="292" y="250" width="58" height="22" rx="11" />
		<path class="ink" pathLength="1" d="M60,250 C110,290 300,300 350,236" />
	{:else if name === 'feeds'}
		<rect class="pc raised" x="62" y="44" width="250" height="236" rx="6" />
		<rect class="pc terracotta" x="80" y="62" width="44" height="16" rx="8" />
		<rect class="pc muted-fill" x="132" y="62" width="40" height="16" rx="8" />
		<rect class="pc muted-fill" x="180" y="62" width="34" height="16" rx="8" />
		<rect class="pc muted-fill" x="222" y="62" width="36" height="16" rx="8" />
		<rect class="bar ochre" x="80" y="100" width="210" height="34" rx="4" />
		<rect class="bar olive" x="80" y="146" width="210" height="34" rx="4" />
		<rect class="bar blue" x="80" y="192" width="210" height="34" rx="4" />
		<rect class="pc clay" x="80" y="238" width="120" height="24" rx="4" />
		<circle class="pc ochre bob" cx="336" cy="88" r="9" />
		<path class="ink thick" pathLength="1" d="M330,58 C350,58 366,74 366,94" />
		<path class="ink thick" pathLength="1" d="M330,36 C362,36 388,62 388,94" />
		<circle class="pc paper-soft bob slow" cx="344" cy="226" r="26" />
		<path class="ink" pathLength="1" d="M326,244 L362,208" />
	{:else if name === 'news'}
		<polygon class="pc raised" points="70,56 316,44 330,262 84,278" />
		<rect class="pc paper-soft" x="98" y="78" width="196" height="16" rx="3" />
		<rect class="pc paper-soft" x="98" y="102" width="140" height="12" rx="3" />
		<rect class="pc blue" x="98" y="128" width="96" height="82" rx="4" />
		<rect class="pc muted-fill" x="206" y="132" width="96" height="8" rx="3" />
		<rect class="pc muted-fill" x="206" y="150" width="84" height="8" rx="3" />
		<rect class="pc muted-fill" x="206" y="168" width="92" height="8" rx="3" />
		<rect class="pc muted-fill" x="206" y="186" width="64" height="8" rx="3" />
		<rect class="pc ochre bob" x="250" y="222" width="92" height="30" rx="15" />
		<text class="pc chip-text bob" x="296" y="242" text-anchor="middle">AI summary</text>
		<path class="ink" pathLength="1" d="M100,240 C140,226 180,250 230,236" />
	{:else if name === 'messages'}
		<rect class="pc raised" x="52" y="62" width="190" height="48" rx="20" />
		<rect class="pc terracotta" x="154" y="130" width="190" height="48" rx="20" />
		<rect class="pc raised" x="52" y="198" width="140" height="48" rx="20" />
		<rect class="pc paper-soft" x="74" y="81" width="120" height="9" rx="3" />
		<rect class="pc ink-fill" x="176" y="149" width="132" height="9" rx="3" />
		<rect class="pc paper-soft" x="74" y="217" width="84" height="9" rx="3" />
		<circle class="pc ochre bob" cx="330" cy="186" r="14" />
		<polygon class="pc olive bob slow" points="300,206 354,218 350,264 326,290 302,270 294,234" />
		<path class="ink" pathLength="1" d="M310,248 L322,260 L342,232" />
	{:else if name === 'notifications'}
		<path
			class="pc ochre bob"
			d="M200,48 C238,48 256,82 256,120 L256,176 L280,206 L120,206 L144,176 L144,120 C144,82 162,48 200,48 Z"
		/>
		<circle class="pc terracotta bob" cx="200" cy="226" r="16" />
		<path class="ink" pathLength="1" d="M110,84 C92,110 92,150 110,176" />
		<path class="ink" pathLength="1" d="M290,84 C308,110 308,150 290,176" />
		<path class="ink" pathLength="1" d="M82,64 C56,104 56,156 82,196" />
		<path class="ink" pathLength="1" d="M318,64 C344,104 344,156 318,196" />
		<rect class="pc olive" x="74" y="254" width="52" height="30" rx="6" />
		<rect class="pc blue" x="140" y="254" width="52" height="30" rx="6" />
		<rect class="pc clay" x="206" y="254" width="52" height="30" rx="6" />
		<rect class="pc raised" x="272" y="254" width="52" height="30" rx="6" />
	{/if}
</svg>

<style>
	.scene {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}

	.ground {
		fill: var(--surface);
	}

	.raised {
		fill: var(--raised);
	}

	.terracotta {
		fill: var(--terracotta);
	}

	.ochre {
		fill: var(--ochre);
	}

	.olive {
		fill: var(--olive);
	}

	.blue {
		fill: var(--dusty-blue);
	}

	.clay {
		fill: var(--clay);
	}

	.paper-soft {
		fill: var(--paper);
		opacity: 0.75;
	}

	.muted-fill {
		fill: var(--muted);
		opacity: 0.6;
	}

	.ink-fill {
		fill: var(--on-terracotta);
		opacity: 0.7;
	}

	.chip-text {
		fill: var(--on-accent);
		font-family: var(--font-body);
		font-size: 13px;
		font-weight: 600;
	}

	.ink {
		fill: none;
		stroke: var(--paper);
		stroke-width: 3;
		stroke-linecap: round;
		stroke-linejoin: round;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		opacity: 0.85;
		transition: stroke-dashoffset 1.1s var(--ease) 0.35s;
	}

	.ink.thick {
		stroke-width: 4;
		transition-delay: 0s;
	}

	.pc,
	.bar {
		transform-box: fill-box;
		transform-origin: center;
	}

	/* Each piece flies in from below with a tilt, then settles. */
	.pc {
		opacity: 0;
		transform: translateY(26px) rotate(-8deg) scale(0.9);
		transition:
			opacity 0.45s var(--ease),
			transform 0.7s var(--ease);
	}

	.bar {
		transform: scaleX(0);
		transform-origin: left center;
		transition: transform 0.9s var(--ease) 0.3s;
	}

	.on .pc {
		opacity: 1;
		transform: none;
	}

	.on .paper-soft {
		opacity: 0.75;
	}

	.on .muted-fill {
		opacity: 0.6;
	}

	.on .ink-fill {
		opacity: 0.7;
	}

	.on .bar {
		transform: none;
	}

	.on .ink {
		stroke-dashoffset: 0;
	}

	.on > :nth-child(2) {
		transition-delay: 0s;
	}

	.on > :nth-child(3) {
		transition-delay: 60ms;
	}

	.on > :nth-child(4) {
		transition-delay: 120ms;
	}

	.on > :nth-child(5) {
		transition-delay: 180ms;
	}

	.on > :nth-child(6) {
		transition-delay: 240ms;
	}

	.on > :nth-child(7) {
		transition-delay: 300ms;
	}

	.on > :nth-child(8) {
		transition-delay: 360ms;
	}

	.on > :nth-child(9) {
		transition-delay: 420ms;
	}

	.on > :nth-child(10) {
		transition-delay: 480ms;
	}

	.on > :nth-child(n + 11) {
		transition-delay: 540ms;
	}

	/* Settled pieces keep drifting. `translate` is separate from `transform`, so the drift
	   never fights the entrance transition. */
	.on .bob {
		animation: drift 5s ease-in-out 0.9s infinite alternate;
	}

	.on .bob.slow {
		animation-duration: 7s;
		animation-direction: alternate-reverse;
	}

	@keyframes drift {
		from {
			translate: 0 0;
			rotate: 0deg;
		}

		to {
			translate: 0 -10px;
			rotate: 4deg;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.pc,
		.bar,
		.ink {
			transition-delay: 0s !important;
		}

		.on .bob {
			animation: none;
		}
	}
</style>
