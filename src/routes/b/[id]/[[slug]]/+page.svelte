<script lang="ts">
	import PostView from '#lib/components/post/PostView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<PostView {data} extras={data.extras} />
