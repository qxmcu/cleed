<!--
  Tag input for stack tags and interests. States: empty, suggestions open (listbox,
  arrow keys), max reached (10), invalid tag. Tags: 1–30 chars, letters, numbers, space, . + # -
-->
<script lang="ts">
	import { X } from '@lucide/svelte';

	type Props = {
		label: string;
		tags?: string[];
		suggestions?: string[];
		max?: number;
		name?: string;
		hint?: string;
		id?: string;
	};
	const uid = $props.id();
	let {
		label,
		tags = $bindable([]),
		suggestions = [],
		max = 10,
		name,
		hint,
		id = `tag-${uid}`
	}: Props = $props();

	const VALID = /^[\p{L}\p{N}][\p{L}\p{N} .+#-]{0,29}$/u;
	let draft = $state('');
	let error = $state('');
	let activeIndex = $state(-1);
	let focused = $state(false);

	const full = $derived(tags.length >= max);
	const matches = $derived(
		draft.trim()
			? suggestions
					.filter(
						(s) =>
							s.toLowerCase().includes(draft.trim().toLowerCase()) &&
							!tags.some((t) => t.toLowerCase() === s.toLowerCase())
					)
					.slice(0, 6)
			: []
	);
	const open = $derived(focused && matches.length > 0 && !full);

	function add(raw: string) {
		const t = raw.trim();
		if (!t) return;
		if (full) {
			error = `You can add up to ${max}.`;
			return;
		}
		if (!VALID.test(t)) {
			error = 'Tags use letters, numbers, spaces and . + # - (up to 30 characters).';
			return;
		}
		if (tags.some((x) => x.toLowerCase() === t.toLowerCase())) {
			error = 'Already added.';
			return;
		}
		tags = [...tags, t];
		draft = '';
		error = '';
		activeIndex = -1;
	}

	function remove(t: string) {
		tags = tags.filter((x) => x !== t);
		error = '';
	}

	function onkeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' && open) {
			e.preventDefault();
			activeIndex = (activeIndex + 1) % matches.length;
		} else if (e.key === 'ArrowUp' && open) {
			e.preventDefault();
			activeIndex = (activeIndex - 1 + matches.length) % matches.length;
		} else if (e.key === 'Enter' || e.key === ',') {
			e.preventDefault();
			add(open && activeIndex >= 0 ? (matches[activeIndex] ?? draft) : draft);
		} else if (e.key === 'Escape') {
			activeIndex = -1;
			focused = false;
		} else if (e.key === 'Backspace' && !draft && tags.length) {
			tags = tags.slice(0, -1);
		}
	}
</script>

<div class="field">
	<label for={id}>{label}</label>
	<div class="box" class:invalid={!!error}>
		<ul class="tags" aria-label="Added">
			{#each tags as t (t)}
				<li class="tag">
					{t}
					<button type="button" class="x" aria-label="Remove {t}" onclick={() => remove(t)}>
						<X size={14} strokeWidth={1.5} />
					</button>
				</li>
			{/each}
		</ul>
		<input
			{id}
			type="text"
			role="combobox"
			autocomplete="off"
			aria-expanded={open}
			aria-controls="{id}-list"
			aria-activedescendant={open && activeIndex >= 0 ? `${id}-opt-${activeIndex}` : undefined}
			aria-invalid={!!error || undefined}
			aria-describedby="{id}-status"
			placeholder={full ? `${max} of ${max} added` : 'Type and press Enter'}
			disabled={full}
			bind:value={draft}
			{onkeydown}
			onfocus={() => (focused = true)}
			onblur={() => setTimeout(() => (focused = false), 120)}
		/>
		{#if name}<input type="hidden" {name} value={tags.join(',')} />{/if}
	</div>
	{#if open}
		<ul class="suggestions" id="{id}-list" role="listbox" aria-label="Suggestions">
			{#each matches as m, i (m)}
				<li
					id="{id}-opt-{i}"
					role="option"
					aria-selected={i === activeIndex}
					class:active={i === activeIndex}
					onmousedown={(e) => {
						e.preventDefault();
						add(m);
					}}
				>
					{m}
				</li>
			{/each}
		</ul>
	{/if}
	<p class="status" class:error={!!error} id="{id}-status" aria-live="polite">
		{#if error}{error}{:else if full}Max reached ({max}). Remove one to add another.{:else}{hint ??
				''}
			{tags.length}/{max}{/if}
	</p>
</div>

<style>
	.field {
		position: relative;
		display: grid;
		gap: var(--space-2);
	}

	label {
		font-size: var(--text-secondary);
		font-weight: 500;
	}

	.box {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--tap);
		padding: var(--space-2);
		border-radius: var(--radius-input);
		background: var(--well);
	}

	.box.invalid {
		background: var(--selected);
	}

	.tags {
		display: contents;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.tag {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		height: 30px;
		padding: 0 var(--space-1) 0 var(--space-3);
		border: 1px solid var(--rule-strong);
		border-radius: var(--radius-sm);
		font-size: var(--text-caption);
	}

	.x {
		display: grid;
		place-items: center;
		width: 24px;
		height: 24px;
		padding: 0;
		border: 0;
		border-radius: var(--radius-full);
		background: transparent;
		color: var(--muted);
		cursor: pointer;
	}

	.x:hover {
		background: var(--hover);
		color: var(--text);
	}

	input {
		flex: 1;
		min-width: 120px;
		min-height: 30px;
		border: 0;
		background: transparent;
		color: var(--text);
	}

	input::placeholder {
		color: var(--muted);
	}

	input:focus {
		outline: none;
	}

	.box:focus-within {
		outline: 2px solid var(--focus-ring);
		outline-offset: 2px;
	}

	.box:has(input:focus:not(:focus-visible)) {
		outline: none;
	}

	.suggestions {
		position: absolute;
		top: 100%;
		left: 0;
		right: 0;
		z-index: var(--z-menu);
		margin: 0;
		padding: var(--space-1);
		list-style: none;
		border-radius: var(--radius-card);
		background: var(--raised);
	}

	.suggestions li {
		display: flex;
		align-items: center;
		min-height: var(--tap);
		padding: 0 var(--space-3);
		border-radius: var(--radius-input);
		cursor: pointer;
	}

	.suggestions li:hover,
	.suggestions li.active {
		background: var(--hover);
	}

	.suggestions li:active {
		background: var(--pressed);
	}

	.status {
		margin: 0;
		color: var(--muted);
		font-size: var(--text-caption);
	}

	.status.error {
		color: var(--danger-text);
	}
</style>
