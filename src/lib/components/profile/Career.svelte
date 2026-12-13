<!--
  Career sections on the profile (build-spec › Career profile › How it shows): Experience,
  Education, Licences and certifications, Skills, Honours and awards, Volunteering, Languages,
  Courses. Each is a vertical timeline, newest first; roles at one place group under it.
  Descriptions collapse to 2 lines with "More". Every entry carries "Self-reported".
-->
<script lang="ts">
	import { BadgeCheck } from '@lucide/svelte';
	import {
		CAUSES,
		EMPLOYMENT_TYPES,
		LOCATION_TYPES,
		PROFICIENCIES,
		SECTION_LABELS,
		SKILL_LEVELS,
		durationLabel,
		monthLabel,
		type CareerKind
	} from '#lib/shared/career.ts';
	import type { CareerEntryView } from '#lib/server/content/career.ts';

	type Props = { entries: CareerEntryView[]; own?: boolean; only?: CareerKind[]; print?: boolean };
	let { entries, own = false, only, print = false }: Props = $props();

	const ORDER: CareerKind[] = [
		'experience',
		'education',
		'certification',
		'skill',
		'award',
		'volunteering',
		'language',
		'course'
	];
	const label = (list: readonly (readonly [string, string])[], id?: string) =>
		list.find(([v]) => v === id)?.[1] ?? '';
	const sections = $derived(
		ORDER.filter((k) => !only || only.includes(k))
			.map((kind) => ({ kind, items: entries.filter((e) => e.kind === kind) }))
			.filter((s) => s.items.length)
	);

	/** Experience grouped by organisation when it repeats ("Zoho · 2 yrs 3 mos"). */
	function groups(items: CareerEntryView[]) {
		const out: { org: string | null; items: CareerEntryView[] }[] = [];
		for (const e of items) {
			const last = out.at(-1);
			if (last && e.organisation && last.org?.toLowerCase() === e.organisation.toLowerCase())
				last.items.push(e);
			else out.push({ org: e.organisation, items: [e] });
		}
		return out;
	}
	function span(items: CareerEntryView[]) {
		const starts = items.map((i) => i.start).filter(Boolean) as string[];
		const first = starts.sort()[0] ?? null;
		const current = items.some((i) => i.current);
		const ends = items.map((i) => i.end).filter(Boolean) as string[];
		const last = ends.sort().at(-1) ?? null;
		return durationLabel(first, last, current).split(' · ')[1] ?? '';
	}
	const years = (e: CareerEntryView) => {
		const s = e.start?.slice(0, 4);
		const end = e.current ? 'Present' : e.end?.slice(0, 4);
		return [s, end].filter(Boolean).join(' – ');
	};
	let open = $state<Record<string, boolean>>({});
</script>

{#snippet entry(e: CareerEntryView, showOrg: boolean)}
	<li class="entry">
		<span class="dot" aria-hidden="true"></span>
		<div class="text">
			{#if e.kind === 'education'}
				<h4>{e.organisation}</h4>
				<p>{[e.details.degree, e.details.field].filter(Boolean).join(', ')}</p>
				<p class="muted">{years(e)}{e.details.grade ? ` · ${e.details.grade}` : ''}</p>
				{#if e.details.activities}<p class="muted">{e.details.activities}</p>{/if}
			{:else if e.kind === 'language'}
				<h4>{e.title}</h4>
				{#if e.details.proficiency}<p class="muted">
						{label(PROFICIENCIES, e.details.proficiency)}
					</p>{/if}
			{:else if e.kind === 'skill'}
				<h4>{e.title}</h4>
				<p class="muted">
					{e.details.level ? `${label(SKILL_LEVELS, e.details.level)} · ` : ''}Used in {e.usedInBuilds ??
						0}
					{e.usedInBuilds === 1 ? 'build' : 'builds'}
				</p>
			{:else}
				<h4>{e.title}</h4>
				{#if showOrg && e.organisation}<p>{e.organisation}</p>{/if}
				<p class="muted">
					{#if e.kind === 'experience'}
						{[
							label(EMPLOYMENT_TYPES, e.details.employmentType),
							e.details.location,
							label(LOCATION_TYPES, e.details.locationType)
						]
							.filter(Boolean)
							.join(' · ')}
					{:else if e.kind === 'volunteering' && e.details.cause}
						{label(CAUSES, e.details.cause)}
					{:else if e.kind === 'certification'}
						{e.start ? `Issued ${monthLabel(e.start)}` : ''}{e.details.noExpiry
							? ' · Doesn’t expire'
							: e.end
								? ` · Expires ${monthLabel(e.end)}`
								: ''}
					{:else if e.kind === 'course' && e.details.number}
						{e.details.number}
					{/if}
				</p>
				{#if e.kind === 'experience' || e.kind === 'volunteering'}
					<p class="muted">{durationLabel(e.start, e.end, e.current)}</p>
				{:else if e.kind === 'award' && e.start}
					<p class="muted">{monthLabel(e.start)}</p>
				{/if}
				{#if e.details.credentialUrl}
					<a href={e.details.credentialUrl} rel="noopener nofollow ugc" target="_blank">
						View credential
					</a>
				{/if}
			{/if}
			{#if e.description}
				<p class="desc" class:clamp={!open[e.id] && !print}>{e.description}</p>
				{#if !print && e.description.length > 140}
					<button type="button" class="more" onclick={() => (open[e.id] = !open[e.id])}>
						{open[e.id] ? 'Less' : 'More'}
					</button>
				{/if}
			{/if}
			{#if e.builds.length}
				<ul class="chips" aria-label="Linked builds">
					{#each e.builds as b (b.id)}<li><a href={b.url}>{b.name}</a></li>{/each}
				</ul>
			{/if}
			<p class="note">
				{#if e.verifiedDomain}
					<span class="verified">
						<BadgeCheck size={14} strokeWidth={1.5} aria-hidden="true" /> Verified at {e.verifiedDomain}
					</span>
				{:else}
					Self-reported
				{/if}
				{#if own && e.visibility !== 'public'}
					· {e.visibility === 'members' ? 'Members only' : 'Only me'}
				{/if}
			</p>
		</div>
	</li>
{/snippet}

<div class="career">
	{#each sections as s (s.kind)}
		<section aria-labelledby="career-{s.kind}">
			<h3 id="career-{s.kind}">{SECTION_LABELS[s.kind]}</h3>
			{#if s.kind === 'experience'}
				<ol class="timeline">
					{#each groups(s.items) as g, gi (gi)}
						{#if g.items.length > 1}
							<li class="group">
								<p class="org">
									<strong>{g.org}</strong> <span class="muted">· {span(g.items)}</span>
								</p>
								<ol class="timeline nested">
									{#each g.items as e (e.id)}{@render entry(e, false)}{/each}
								</ol>
							</li>
						{:else}
							{@render entry(g.items[0]!, true)}
						{/if}
					{/each}
				</ol>
			{:else}
				<ol class="timeline">
					{#each s.items as e (e.id)}{@render entry(e, true)}{/each}
				</ol>
			{/if}
		</section>
	{/each}
</div>

<style>
	.career {
		display: grid;
		gap: var(--space-5);
	}

	h3 {
		margin: 0 0 var(--space-3);
		font-family: var(--font-heading);
		font-size: var(--text-small-heading);
	}

	.timeline {
		list-style: none;
		margin: 0;
		padding: 0 0 0 var(--space-2);
		display: grid;
		gap: var(--space-4);
		border-left: 1px solid var(--rule);
	}

	.nested {
		margin-top: var(--space-3);
	}

	.entry {
		display: grid;
		grid-template-columns: 12px 1fr;
		gap: var(--space-2);
		margin-left: calc(-1 * var(--space-2) - 4px);
	}

	.group {
		padding-left: var(--space-3);
	}

	.dot {
		width: 7px;
		height: 7px;
		margin-top: 7px;
		border-radius: var(--radius-full);
		background: var(--paper);
	}

	.text {
		display: grid;
		gap: 2px;
		min-width: 0;
	}

	h4,
	p {
		margin: 0;
		overflow-wrap: anywhere;
	}

	h4 {
		font-size: var(--text-body);
	}

	.muted,
	.note {
		color: var(--muted);
		font-size: var(--text-secondary);
	}

	.note {
		font-size: var(--text-caption);
	}

	.verified {
		display: inline-flex;
		gap: var(--space-1);
		align-items: center;
		color: var(--olive-text);
	}

	.desc {
		white-space: pre-line;
	}

	.clamp {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}

	.more {
		justify-self: start;
		min-height: var(--tap);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--terracotta-text);
		font: inherit;
		cursor: pointer;
	}

	.chips {
		list-style: none;
		margin: var(--space-1) 0 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.chips a {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		padding: 0 var(--space-3);
		border-radius: var(--radius-full);
		background: var(--surface);
		color: var(--paper);
		font-size: var(--text-secondary);
		text-decoration: none;
	}
</style>
