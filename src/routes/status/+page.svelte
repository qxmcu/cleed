<script lang="ts">
	import { CircleCheck, CircleAlert, CircleHelp } from '@lucide/svelte';
	import { relativeTime } from '#lib/shared/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const allOk = $derived(data.dbOk && data.jobs.every((j) => j.state === 'ok'));
	const LABEL = { ok: 'Running', late: 'Late', failing: 'Failing', unknown: 'No runs yet' };
</script>

<svelte:head>
	<title>Status · cleed.</title>
	<meta name="description" content="Whether Cleed and its background jobs are running." />
</svelte:head>

<article class="page" aria-labelledby="status-h">
	<h1 id="status-h">Status</h1>
	<p class="summary" role="status">
		{#if allOk}
			<CircleCheck size={20} strokeWidth={1.5} aria-hidden="true" /> Everything is running.
		{:else if !data.dbOk}
			<CircleAlert size={20} strokeWidth={1.5} aria-hidden="true" /> The database isn’t answering right
			now.
		{:else}
			<CircleAlert size={20} strokeWidth={1.5} aria-hidden="true" /> Cleed is up. Some background jobs
			are behind.
		{/if}
	</p>
	<ul class="jobs">
		{#each data.jobs as job (job.name)}
			<li>
				<span class="name">{job.name}</span>
				<span class="state {job.state}">
					{#if job.state === 'ok'}<CircleCheck size={16} strokeWidth={1.5} aria-hidden="true" />
					{:else if job.state === 'unknown'}<CircleHelp
							size={16}
							strokeWidth={1.5}
							aria-hidden="true"
						/>
					{:else}<CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" />{/if}
					{LABEL[job.state as keyof typeof LABEL]}{job.lastRun
						? ` · ${relativeTime(job.lastRun, data.checkedAt)} ago`
						: ''}
				</span>
			</li>
		{/each}
	</ul>
	<p class="muted">
		Problems and fixes are posted in the <a href="/changelog">changelog</a>. To report one, use
		<a href="https://github.com/qxmcu/cleed/issues">GitHub issues</a>.
	</p>
</article>

<style>
	.page {
		display: grid;
		gap: var(--space-3);
		max-width: var(--max-text);
		margin: 0 auto;
		padding: var(--space-4) var(--space-3);
	}

	h1 {
		margin: 0;
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
	}

	.summary {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		font-weight: 600;
	}

	.jobs {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.jobs li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-2);
		min-height: var(--tap);
		align-items: center;
		padding: var(--space-2) var(--space-3);
		border-radius: var(--radius-card);
		background: var(--surface);
	}

	.state {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		color: var(--muted);
	}

	.state.ok {
		color: var(--olive-text);
	}

	.state.late,
	.state.failing {
		color: var(--terracotta-text);
	}

	.muted {
		margin: 0;
		color: var(--muted);
	}
</style>
