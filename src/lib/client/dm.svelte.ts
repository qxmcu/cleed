// One open chat in the browser: the message list, optimistic sends with a failed/retry state,
// live updates from the relay socket (with quiet reconnects), and a slow poll when no socket is
// available. The socket only says "something changed"; the text always comes from /api.
import { invalidate } from '$app/navigation';
import { api } from './api.ts';
import type { ConversationView, DmMessage } from '#lib/server/dm/service.ts';

export type Pending = {
	tempId: string;
	text: string;
	replyTo: DmMessage['replyTo'];
	status: 'sending' | 'failed';
	error?: string;
	createdAt: number;
};

const POLL_VISIBLE_MS = 8_000;
const POLL_FALLBACK_MS = 20_000;
const TYPING_SEND_GAP_MS = 2_500;
const TYPING_SHOW_MS = 4_000;
const MAX_BACKOFF_MS = 30_000;
// Matches DM_MEDIA_REFRESH_MAX on the server.
const MEDIA_REFRESH_MAX = 25;

export class Chat {
	conversation = $state<ConversationView>(null as unknown as ConversationView);
	messages = $state<DmMessage[]>([]);
	pending = $state<Pending[]>([]);
	olderCursor = $state<number | null>(null);
	loadingOlder = $state(false);
	typing = $state(false);
	live = $state(false);
	loadError = $state<string | null>(null);

	#id: string;
	#socket: WebSocket | null = null;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#typingTimer: ReturnType<typeof setTimeout> | null = null;
	#lastTypingSent = 0;
	#backoff = 1_000;
	#closed = false;
	#fetching: Promise<void> | null = null;
	#again = false;
	#onVisible = () => {
		if (document.visibilityState === 'visible') {
			void this.refresh();
			this.markRead();
		}
	};

	// Highest seq already sent to /read, so polling doesn't repeat the write.
	#readSent = 0;

	// Chat photos whose signed links ran out, waiting for one batched /media request.
	// Plain bookkeeping, not rendered, so not a SvelteMap.
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	#staleMedia = new Map<string, ((url: string | null) => void)[]>();
	#mediaTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(initial: {
		conversation: ConversationView;
		messages: DmMessage[];
		olderCursor: number | null;
	}) {
		this.#id = initial.conversation.id;
		this.conversation = initial.conversation;
		this.messages = initial.messages;
		this.olderCursor = initial.olderCursor;
	}

	get id() {
		return this.#id;
	}

	start() {
		this.#closed = false;
		document.addEventListener('visibilitychange', this.#onVisible);
		this.markRead();
		void this.#connect();
	}

	stop() {
		this.#closed = true;
		document.removeEventListener('visibilitychange', this.#onVisible);
		if (this.#timer) clearTimeout(this.#timer);
		if (this.#typingTimer) clearTimeout(this.#typingTimer);
		this.#socket?.close(1000);
		this.#socket = null;
	}

	#merge(incoming: DmMessage[]) {
		if (!incoming.length) return;
		// A plain object keyed by id: a local lookup, not reactive state.
		const byId: Record<string, DmMessage> = {};
		for (const m of this.messages) byId[m.id] = m;
		for (const m of incoming) byId[m.id] = m;
		this.messages = Object.values(byId).sort((a, b) => a.seq - b.seq);
	}

	/** Fetches what changed since the version we have. Calls made while one runs are coalesced. */
	refresh(): Promise<void> {
		if (this.#fetching) {
			this.#again = true;
			return this.#fetching;
		}
		this.#fetching = (async () => {
			do {
				this.#again = false;
				const res = await api<{
					conversation: ConversationView;
					messages: DmMessage[];
					reset: boolean;
				}>(`/dm/${this.#id}/changes?v=${this.conversation.version}`);
				if (!res.ok) {
					if (res.status === 404) this.conversation = { ...this.conversation, closed: true };
					break;
				}
				if (res.data.reset) {
					const page = await api<{
						conversation: ConversationView;
						messages: DmMessage[];
						olderCursor: number | null;
					}>(`/dm/${this.#id}`);
					if (page.ok) {
						this.messages = page.data.messages;
						this.olderCursor = page.data.olderCursor;
						this.conversation = page.data.conversation;
					}
				} else {
					const hadNewFromThem = res.data.messages.some(
						(m) => !m.mine && !this.messages.some((x) => x.id === m.id)
					);
					this.#merge(res.data.messages);
					this.conversation = res.data.conversation;
					if (hadNewFromThem) {
						this.typing = false;
						this.markRead();
					}
				}
			} while (this.#again);
			this.#fetching = null;
		})();
		return this.#fetching;
	}

	markRead() {
		if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
		const last = this.messages.at(-1);
		if (!last || this.conversation.waitingOnMe || last.seq <= this.#readSent) return;
		this.#readSent = last.seq;
		void api(`/dm/${this.#id}/read`, { body: { seq: last.seq } }).then((res) => {
			// Clear the chat badge and the inbox's unread mark without a full reload.
			if (res.ok) void invalidate('app:shell').then(() => invalidate('dm:inbox'));
		});
	}

	async loadOlder() {
		if (!this.olderCursor || this.loadingOlder) return;
		this.loadingOlder = true;
		const res = await api<{ messages: DmMessage[]; olderCursor: number | null }>(
			`/dm/${this.#id}?before=${this.olderCursor}`
		);
		this.loadingOlder = false;
		if (!res.ok) return;
		this.#merge(res.data.messages);
		this.olderCursor = res.data.olderCursor;
	}

	async send(text: string, replyTo: DmMessage['replyTo'] = null) {
		const p: Pending = {
			tempId: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
			text,
			replyTo,
			status: 'sending',
			createdAt: Date.now()
		};
		this.pending = [...this.pending, p];
		await this.#deliver(p.tempId);
	}

	/** Photos (only where the chat allows them): sent once the upload finishes. */
	async sendImage(sha: string, alt: string) {
		const res = await api<DmMessage>(`/dm/${this.#id}/messages`, { body: { image: { sha, alt } } });
		if (res.ok) {
			this.#merge([res.data]);
			void this.refresh();
		}
		return res;
	}

	async sendGif(sha: string) {
		const res = await api<DmMessage>(`/dm/${this.#id}/messages`, { body: { gif: { sha } } });
		if (res.ok) {
			this.#merge([res.data]);
			void this.refresh();
		}
		return res;
	}

	async retry(tempId: string) {
		this.pending = this.pending.map((p) =>
			p.tempId === tempId ? { ...p, status: 'sending', error: undefined } : p
		);
		await this.#deliver(tempId);
	}

	discard(tempId: string) {
		this.pending = this.pending.filter((p) => p.tempId !== tempId);
	}

	// Sends go out one at a time, in the order they were written, so they arrive in order (7·M6).
	#queue: Promise<void> = Promise.resolve();
	#deliver(tempId: string) {
		const next = this.#queue.then(() => this.#deliverNow(tempId));
		this.#queue = next.catch(() => undefined);
		return next;
	}

	async #deliverNow(tempId: string) {
		const p = this.pending.find((x) => x.tempId === tempId);
		if (!p) return;
		// The temp id doubles as the message's client id, so a retry never sends it twice.
		const res = await api<DmMessage>(`/dm/${this.#id}/messages`, {
			body: { text: p.text, replyTo: p.replyTo?.id ?? null, clientId: p.tempId }
		});
		if (res.ok) {
			// Swap the pending bubble for the stored one in the same frame (no jump).
			this.#merge([res.data]);
			this.pending = this.pending.filter((x) => x.tempId !== tempId);
			this.conversation = {
				...this.conversation,
				lastSeq: Math.max(this.conversation.lastSeq, res.data.seq)
			};
			void this.refresh();
		} else {
			this.pending = this.pending.map((x) =>
				x.tempId === tempId ? { ...x, status: 'failed', error: res.message } : x
			);
		}
	}

	async edit(id: string, text: string) {
		const res = await api(`/dm/messages/${id}`, { method: 'PATCH', body: { text } });
		if (res.ok) {
			this.messages = this.messages.map((m) => (m.id === id ? { ...m, text, edited: true } : m));
			void this.refresh();
		}
		return res;
	}

	async remove(id: string, scope: 'me' | 'all') {
		const res = await api(`/dm/messages/${id}?scope=${scope}`, { method: 'DELETE' });
		if (res.ok) {
			this.messages =
				scope === 'me'
					? this.messages.filter((m) => m.id !== id)
					: this.messages.map((m) =>
							m.id === id
								? { ...m, text: null, deleted: true, image: null, link: null, reactions: [] }
								: m
						);
			void this.refresh();
		}
		return res;
	}

	async react(id: string, emoji: string | null) {
		// Optimistic: show the reaction straight away, correct it from the server after.
		this.messages = this.messages.map((m) => {
			if (m.id !== id) return m;
			const reactions = m.reactions
				.map((r) => (r.mine ? { ...r, count: r.count - 1, mine: false } : r))
				.filter((r) => r.count > 0);
			if (emoji) {
				const existing = reactions.find((r) => r.emoji === emoji);
				if (existing) {
					existing.count++;
					existing.mine = true;
				} else reactions.push({ emoji, count: 1, mine: true });
			}
			return { ...m, reactions };
		});
		const res = await api(`/dm/messages/${id}/reaction`, { method: 'PUT', body: { emoji } });
		void this.refresh();
		return res;
	}

	sendTyping() {
		const now = Date.now();
		if (now - this.#lastTypingSent < TYPING_SEND_GAP_MS) return;
		this.#lastTypingSent = now;
		if (this.#socket?.readyState === WebSocket.OPEN) this.#socket.send('{"t":"typing"}');
	}

	#schedulePoll(ms: number) {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = setTimeout(async () => {
			if (this.#closed) return;
			if (document.visibilityState === 'visible') await this.refresh();
			if (!this.live) this.#schedulePoll(ms);
		}, ms);
	}

	async #connect() {
		if (this.#closed || this.conversation.closed || this.conversation.blocked) return;
		const res = await api<{ socket: { url: string; ticket: string } | null }>(
			`/dm/${this.#id}/socket`,
			{
				method: 'POST'
			}
		);
		const socket = res.ok ? res.data.socket : null;
		if (!socket || typeof WebSocket === 'undefined') {
			// No relay: poll quietly while the chat is on screen.
			this.#schedulePoll(POLL_VISIBLE_MS);
			return;
		}
		let ws: WebSocket;
		try {
			ws = new WebSocket(socket.url);
		} catch {
			this.#schedulePoll(POLL_VISIBLE_MS);
			return;
		}
		this.#socket = ws;
		ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', ticket: socket.ticket }));
		ws.onmessage = (e) => {
			let msg: { t?: string; u?: string; seq?: number };
			try {
				msg = JSON.parse(String(e.data));
			} catch {
				return;
			}
			if (msg.t === 'ready') {
				this.live = true;
				this.#backoff = 1_000;
				if (this.#timer) clearTimeout(this.#timer);
				// Catch up on anything sent while we were connecting.
				void this.refresh();
			} else if (msg.t === 'changed') void this.refresh();
			else if (msg.t === 'typing') {
				this.typing = true;
				if (this.#typingTimer) clearTimeout(this.#typingTimer);
				this.#typingTimer = setTimeout(() => (this.typing = false), TYPING_SHOW_MS);
			} else if (
				msg.t === 'read' &&
				typeof msg.seq === 'number' &&
				this.conversation.theirReadSeq !== null
			)
				this.conversation = {
					...this.conversation,
					theirReadSeq: Math.max(this.conversation.theirReadSeq, msg.seq)
				};
			else if (msg.t === 'closed') void this.refresh();
		};
		ws.onclose = (e) => {
			this.live = false;
			this.#socket = null;
			if (this.#closed) return;
			if (e.code === 4003) {
				// Kicked or the ticket expired: reload, and reconnect only while the chat is still
				// open to us, so a long session doesn't fall back to polling for good (7·L14).
				void this.refresh().then(() => {
					if (this.#closed || this.conversation.closed || this.conversation.blocked) return;
					this.#schedulePoll(POLL_FALLBACK_MS);
					const wait = this.#backoff;
					this.#backoff = Math.min(this.#backoff * 2, MAX_BACKOFF_MS);
					setTimeout(() => void this.#connect(), wait);
				});
				return;
			}
			// Reconnect quietly with backoff; poll slowly meanwhile so nothing is missed.
			this.#schedulePoll(POLL_FALLBACK_MS);
			const wait = this.#backoff;
			this.#backoff = Math.min(this.#backoff * 2, MAX_BACKOFF_MS);
			setTimeout(() => void this.#connect(), wait);
		};
	}

	/**
	 * A fresh signed link for a chat photo (its old one expired or failed to load). Requests in the
	 * same moment go out together; the new link is written into the message, so every copy on
	 * screen picks it up. Resolves null when the photo can't be shown any more.
	 */
	freshMediaUrl(sha: string): Promise<string | null> {
		return new Promise((resolve) => {
			const waiting = this.#staleMedia.get(sha);
			if (waiting) waiting.push(resolve);
			else this.#staleMedia.set(sha, [resolve]);
			if (!this.#mediaTimer) this.#mediaTimer = setTimeout(() => void this.#flushStaleMedia(), 50);
		});
	}

	async #flushStaleMedia() {
		this.#mediaTimer = null;
		const batch = [...this.#staleMedia].slice(0, MEDIA_REFRESH_MAX);
		for (const [sha] of batch) this.#staleMedia.delete(sha);
		if (this.#staleMedia.size)
			this.#mediaTimer = setTimeout(() => void this.#flushStaleMedia(), 50);
		const query = batch.map(([sha]) => `sha=${sha}`).join('&');
		const res = await api<{ urls: Record<string, string> }>(`/dm/${this.#id}/media?${query}`);
		const urls = res.ok ? res.data.urls : {};
		for (const m of this.messages)
			if (m.image && urls[m.image.sha]) m.image.url = urls[m.image.sha]!;
		for (const [sha, waiting] of batch) for (const done of waiting) done(urls[sha] ?? null);
	}
}
