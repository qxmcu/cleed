<!-- Legal checkpoint 7: the one-time notice before a first post. Wording from the spec. -->
<script lang="ts">
	import Dialog from './Dialog.svelte';
	let { open = $bindable(false), onaccept }: { open?: boolean; onaccept: () => void } = $props();
</script>

<Dialog
	bind:open
	title="Before you post"
	variant="confirm"
	confirmLabel="I understand"
	size="sm"
	onconfirm={() => {
		open = false;
		onaccept();
	}}
>
	<p>
		You own what you post. Posting gives Cleed a licence to show it on Cleed. Don't post others'
		work without permission, private info about anyone, or anything illegal.
	</p>
</Dialog>
