<script lang="ts">
	import Editor from '#lib/components/editor/Editor.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<Editor {data} />
