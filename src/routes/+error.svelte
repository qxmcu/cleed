<script lang="ts">
	import { page } from '$app/state';
	import SystemPage from '#lib/components/SystemPage.svelte';
	import { systemState } from '#lib/shared/system-states.ts';

	const sys = $derived(
		systemState({
			status: page.status,
			code: page.error?.code,
			errorId: page.error?.errorId,
			retryAfter: page.error?.retryAfter,
			until: page.error?.until,
			path: page.url.pathname
		})
	);
</script>

<svelte:head>
	<title>{sys.title} · cleed.</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<SystemPage state={sys} />
