<script lang="ts">
	import NewsPage from '../NewsPage.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<NewsPage {data} />
