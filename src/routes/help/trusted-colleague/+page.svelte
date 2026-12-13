<!-- Help: Trusted colleague, for teens and parents. -->
<svelte:head>
	<title>Trusted colleague · Help · cleed.</title>
	<meta name="description" content="How Trusted colleagues work on Cleed, for teens and parents." />
</svelte:head>

<article class="help" aria-labelledby="h">
	<h1 id="h">Trusted colleague</h1>
	<p class="lede">
		A Trusted colleague is someone a member under 18 chooses to message privately on Cleed: a
		teammate, a mentor, or a friend from a coding club. It’s the only way an adult and a teen can
		message each other here.
	</p>

	<h2>For teens</h2>
	<ul>
		<li>
			You can always message other teens who follow you back. A Trusted colleague is for anyone else
			you know and trust.
		</li>
		<li>
			Only you can start it. Go to <a href="/settings/messages">Settings › Messages</a> and create an
			invite link. It works once and runs out after 24 hours. Send it to the person yourself.
		</li>
		<li>They open the link while signed in and accept.</li>
		<li>Another teen: you can message each other straight away.</li>
		<li>
			An adult: your parent or guardian (the one who approved your account) gets an email and has to
			approve before any message can be sent.
		</li>
		<li>
			You can have up to 10. You can remove anyone at any time from Settings › Messages. They aren’t
			told, and your chat closes.
		</li>
		<li>
			Never share your address, school or photos with people you don’t know. Tell a trusted adult.
			Report anything that feels wrong. Reports from teens always go to the top of the queue.
		</li>
	</ul>

	<h2>For parents and guardians</h2>
	<ul>
		<li>
			Adults can never send a Trusted colleague request to a teen, and the option doesn’t appear on
			teen profiles. Only your child can create an invite.
		</li>
		<li>
			When an adult accepts your child’s invite, we email you. Nothing can be sent until you
			approve.
		</li>
		<li>
			The link in that email shows all of your child’s Trusted colleagues (names only, never
			messages), and you can remove any of them. Your child can also ask Cleed to email you a fresh
			link.
		</li>
		<li>
			In a chat between your child and an adult, photos are off, links show only as safe previews, a
			safety banner is always shown, and every message is checked automatically. Messages that look
			like someone asking to move to another app, asking for photos, asking to keep secrets, asking
			to meet, or offering gifts or money go straight to our moderators as high priority.
		</li>
		<li>
			Messages are stored encrypted but are not end-to-end encrypted. Moderators can read messages
			only when someone reports them, and every time is logged.
		</li>
	</ul>

	<p>
		More: <a href="/legal/teens">Teen Safety and Parental Consent</a> ·
		<a href="/legal/privacy#direct-messages">Privacy Notice › Direct messages</a> ·
		<a href="/legal/guidelines#direct-messages">Community Guidelines › Direct messages</a>
	</p>
</article>

<style>
	.help {
		display: grid;
		gap: var(--space-3);
		max-width: var(--max-text);
		padding: var(--space-5) 0 var(--space-7);
	}

	h1 {
		font-family: var(--font-heading);
		font-size: var(--text-page-title);
		margin: 0;
	}

	h2 {
		font-family: var(--font-heading);
		font-size: var(--text-section);
		margin: var(--space-4) 0 0;
	}

	.lede {
		font-size: var(--text-card-title);
	}

	ul {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding-left: var(--space-5);
	}

	p {
		margin: 0;
	}
</style>
