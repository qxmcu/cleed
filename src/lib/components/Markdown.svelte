<!--
  Markdown view. `html` is the stored output of the write-time renderer (raw HTML off,
  allowlist-sanitised before it is saved); this component never renders unsanitised input.
  Covers headings, lists, quotes, tables, code (highlight classes + copy button, long blocks
  collapsed), images, link-out embeds and masked words.
-->
<script lang="ts">
	import { enhanceMarkdown } from './markdown-enhance.ts';

	let { html }: { html: string } = $props();
</script>

<div class="md" use:enhanceMarkdown>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- stored HTML was sanitised by the allowlist renderer at write time -->
	{@html html}
</div>

<style>
	.md {
		max-width: var(--max-text);
		font-size: var(--text-body);
		line-height: var(--leading-body);
		overflow-wrap: anywhere;
	}

	.md :global(:where(h1, h2, h3, h4)) {
		margin: var(--space-5) 0 var(--space-2);
		line-height: var(--leading-heading);
	}

	.md :global(h1) {
		font-size: var(--text-section);
	}

	.md :global(h2) {
		font-size: var(--text-card-title);
	}

	.md :global(:where(h3, h4)) {
		font-size: var(--text-small-heading);
	}

	.md :global(:where(p, ul, ol, blockquote, table, .code-wrap, figure)) {
		margin: 0 0 var(--space-4);
	}

	.md :global(:where(ul, ol)) {
		padding-left: var(--space-5);
	}

	.md :global(li + li) {
		margin-top: var(--space-1);
	}

	.md :global(blockquote) {
		padding: var(--space-2) var(--space-4);
		border-left: 3px solid var(--rule);
		color: var(--muted);
	}

	.md :global(table) {
		display: block;
		overflow-x: auto;
		border-collapse: collapse;
		font-size: var(--text-secondary);
	}

	.md :global(:where(th, td)) {
		padding: var(--space-2) var(--space-3);
		border-bottom: 1px solid var(--rule);
		text-align: left;
	}

	.md :global(th) {
		font-weight: 600;
	}

	.md :global(:not(pre) > code) {
		padding: 1px var(--space-1);
		border-radius: var(--radius-input);
		background: var(--fill);
		font-size: 0.9em;
	}

	.md :global(.code-wrap) {
		position: relative;
	}

	.md :global(pre) {
		margin: 0;
		padding: var(--space-4);
		overflow-x: auto;
		border-radius: var(--radius-card);
		background: var(--surface);
		font-size: var(--text-secondary);
		line-height: 1.6;
		tab-size: 2;
	}

	.md :global(.code-wrap.collapsed pre) {
		max-height: calc(30 * 1.6em + 2 * var(--space-4));
		overflow-y: hidden;
	}

	.md :global(.code-copy) {
		position: absolute;
		top: var(--space-2);
		right: var(--space-2);
		min-height: 36px;
		padding: 0 var(--space-3);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-caption);
		cursor: pointer;
	}

	.md :global(.code-more) {
		width: 100%;
		min-height: var(--tap);
		margin-top: var(--space-1);
		border: 0;
		border-radius: var(--radius-button);
		background: var(--fill);
		color: var(--paper);
		font-size: var(--text-secondary);
		cursor: pointer;
	}

	.md :global(:where(.code-copy, .code-more):hover) {
		background: var(--hover);
	}

	.md :global(:where(.code-copy, .code-more):active) {
		background: var(--pressed);
	}

	.md :global(.tok-kw) {
		color: var(--terracotta-text);
	}

	.md :global(.tok-str) {
		color: var(--olive-text);
	}

	.md :global(.tok-num) {
		color: var(--ochre-text);
	}

	.md :global(.tok-fn) {
		color: var(--dusty-blue-text);
	}

	.md :global(.tok-com) {
		color: var(--muted);
		font-style: italic;
	}

	.md :global(img) {
		max-width: 100%;
		height: auto;
		border-radius: var(--radius-card);
	}

	.md :global(.embed) {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background: var(--surface);
		color: var(--paper);
		text-decoration: none;
	}

	.md :global(.embed:hover) {
		background: var(--hover);
	}

	.md :global(.embed:active) {
		background: var(--pressed);
	}

	.md :global(.masked) {
		padding: 0 2px;
		border-radius: var(--radius-input);
		background: var(--fill);
	}

	.md :global(hr) {
		margin: var(--space-5) 0;
	}

	/* Syntax colours from the palette tokens (highlight.js classes). */
	.md :global(:where(.hljs-keyword, .hljs-built_in, .hljs-selector-tag)) {
		color: var(--terracotta-text);
	}

	.md :global(:where(.hljs-string, .hljs-attr, .hljs-regexp)) {
		color: var(--olive-text);
	}

	.md :global(:where(.hljs-number, .hljs-literal, .hljs-type)) {
		color: var(--ochre-text);
	}

	.md :global(:where(.hljs-title, .hljs-function, .hljs-name)) {
		color: var(--dusty-blue-text);
	}

	.md :global(:where(.hljs-comment, .hljs-meta)) {
		color: var(--muted);
		font-style: italic;
	}
</style>
