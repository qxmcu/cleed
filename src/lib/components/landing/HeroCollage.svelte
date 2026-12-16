<!--
  The landing hero's paper-cut collage: a star being placed onto a growing collage
  (spec › Microcopy and illustrations, scene 1). Pieces settle on load, then keep drifting;
  layers shift at different speeds while the page scrolls (driven by --sy, the scroll offset
  that Landing.svelte sets through CSSOM). Decorative only.
-->
<svg class="collage" viewBox="0 0 480 400" aria-hidden="true" data-illustration="hero">
	<g class="layer back">
		<polygon
			class="ground"
			points="24,70 80,50 150,62 214,40 290,56 350,38 420,58 460,92 448,170 466,240 446,320 470,368 400,380 320,370 240,384 160,372 90,382 30,366 40,290 18,220 34,150"
		/>
		<circle class="piece blue float-b" cx="392" cy="118" r="34" />
		<rect class="piece clay float-a" x="52" y="96" width="58" height="58" rx="4" />
	</g>
	<g class="layer mid">
		<polygon class="piece olive float-a" points="96,300 126,190 232,170 272,284 186,336" />
		<polygon class="piece ochre float-b" points="226,292 278,206 380,226 362,330 270,340" />
		<rect class="piece raised float-c" x="150" y="226" width="120" height="74" rx="6" />
		<rect class="piece paper-soft" x="166" y="244" width="80" height="9" rx="3" />
		<rect class="piece muted-fill" x="166" y="262" width="56" height="8" rx="3" />
		<rect class="piece terracotta" x="166" y="278" width="40" height="10" rx="3" />
	</g>
	<g class="layer front">
		<g class="star-drop">
			<polygon
				class="star terracotta"
				points="236,60 252,104 300,104 262,132 276,178 236,150 196,178 210,132 172,104 220,104"
			/>
		</g>
		<path class="ink" pathLength="1" d="M320,60 C368,76 384,110 362,140" />
		<path
			class="ink late"
			pathLength="1"
			d="M60,346 C140,320 230,362 330,340 C370,332 400,346 420,336"
		/>
		<polygon class="piece clay float-c" points="410,220 432,212 438,236" />
		<rect class="piece ochre float-a" x="64" y="200" width="16" height="16" rx="2" />
		<circle class="piece paper-soft float-b" cx="420" cy="290" r="7" />
	</g>
</svg>

<style>
	.collage {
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
		fill: var(--accent);
	}

	.ochre {
		fill: var(--tone-ochre);
	}

	.olive {
		fill: var(--tone-olive);
	}

	.blue {
		fill: var(--tone-blue);
	}

	.clay {
		fill: var(--tone-clay);
	}

	.paper-soft {
		fill: var(--text);
		opacity: 0.75;
	}

	.muted-fill {
		fill: var(--muted);
		opacity: 0.6;
	}

	.layer {
		transition: transform 0.1s linear;
	}

	/* Parallax: --sy is the page scroll offset in px (unitless), set by the landing page. */
	.back {
		transform: translateY(calc(var(--sy, 0) * 0.06px));
	}

	.mid {
		transform: translateY(calc(var(--sy, 0) * -0.04px));
	}

	.front {
		transform: translateY(calc(var(--sy, 0) * -0.12px));
	}

	.piece,
	.star {
		transform-box: fill-box;
		transform-origin: center;
	}

	.piece {
		animation: settle 0.9s var(--ease) both;
	}

	.mid .piece {
		animation-delay: 0.15s;
	}

	.front .piece {
		animation-delay: 0.3s;
	}

	.float-a {
		animation:
			settle 0.9s var(--ease) both,
			float-a 6s ease-in-out 1s infinite alternate;
	}

	.float-b {
		animation:
			settle 0.9s var(--ease) 0.1s both,
			float-b 7s ease-in-out 1s infinite alternate;
	}

	.float-c {
		animation:
			settle 0.9s var(--ease) 0.2s both,
			float-c 5s ease-in-out 1s infinite alternate;
	}

	/* The star is placed onto the collage, then turns slowly. */
	.star-drop {
		animation: place 1.2s var(--ease) 0.4s both;
	}

	.star {
		animation: turn 14s linear 1.6s infinite;
	}

	.ink {
		fill: none;
		stroke: var(--text);
		stroke-width: 3;
		stroke-linecap: round;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		opacity: 0.85;
		animation: draw 1.2s var(--ease) 1s forwards;
	}

	.ink.late {
		animation-delay: 1.4s;
	}

	@keyframes settle {
		from {
			opacity: 0;
			transform: translateY(30px) rotate(-10deg) scale(0.85);
		}

		to {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes place {
		0% {
			opacity: 0;
			transform: translate(40px, -90px) rotate(-40deg) scale(1.3);
		}

		70% {
			opacity: 1;
			transform: translate(0, 6px) rotate(4deg) scale(0.97);
		}

		100% {
			opacity: 1;
			transform: none;
		}
	}

	@keyframes turn {
		from {
			rotate: 0deg;
		}

		to {
			rotate: 360deg;
		}
	}

	@keyframes draw {
		to {
			stroke-dashoffset: 0;
		}
	}

	@keyframes float-a {
		to {
			translate: 0 -12px;
			rotate: 3deg;
		}
	}

	@keyframes float-b {
		to {
			translate: 8px -8px;
			rotate: -4deg;
		}
	}

	@keyframes float-c {
		to {
			translate: -6px 10px;
			rotate: 6deg;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.layer {
			transform: none;
		}

		.ink {
			stroke-dashoffset: 0;
		}
	}
</style>
