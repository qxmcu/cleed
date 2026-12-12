<!-- Relative time ("3h", "12 Mar") with the full date and time on hover (spec: Microcopy). -->
<script lang="ts">
	import { fullTime, relativeTime } from '#lib/shared/format.ts';

	let { at, now }: { at: number; now?: number } = $props();
	const iso = $derived(new Date(at).toISOString());
</script>

<time datetime={iso} title={fullTime(at)}>{relativeTime(at, now)}</time>

<style>
	time {
		color: inherit;
		white-space: nowrap;
	}
</style>
