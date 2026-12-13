<script lang="ts">
	import Modlog from '../../../modlog/+page.svelte';
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
</script>

<Modlog {data} />
