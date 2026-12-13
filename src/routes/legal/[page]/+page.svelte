<script lang="ts">
	import LegalPage from '#lib/components/legal/LegalPage.svelte';
	import GrievanceForm from '#lib/components/legal/GrievanceForm.svelte';
	import CopyrightForm from '#lib/components/legal/CopyrightForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<LegalPage doc={data.doc} base="/legal/{data.doc.slug}" />
{#if data.doc.slug === 'grievance'}<GrievanceForm />{/if}
{#if data.doc.slug === 'copyright'}<CopyrightForm />{/if}
