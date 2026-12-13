// cleed-dm: the live relay for direct messages (one Durable Object per conversation).
// - The main Worker calls `ticket()` after checking the member may read the conversation, and
//   gives the browser a one-time ticket.
// - The browser opens wss://cleed-dm…/socket/<conversationId>, sends {t:'auth', ticket} first,
//   and then gets pings ({t:'changed', v}) when something changes, and typing and read events.
// - The main Worker calls `publish()` after every write and `kick()` when someone loses access.
// It stores only ticket hashes and member ids, never message text. WebSockets hibernate, so an
// idle open chat costs no duration.
import { DurableObject } from 'cloudflare:workers';

type Env = { ROOM: DurableObjectNamespace<DmRoom>; APP_ORIGIN: string };
type Attachment = { userId: string | null; opened: number };
export type RoomEvent =
	{ t: 'changed'; v: number } | { t: 'read'; u: string; seq: number } | { t: 'closed' };

const TICKET_TTL_MS = 60_000;
const AUTH_TIMEOUT_MS = 10_000;
const TYPING_GAP_MS = 2_000;

async function sha256(value: string): Promise<string> {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export class DmRoom extends DurableObject<Env> {
	private lastTyping = new Map<string, number>();

	constructor(ctx: DurableObjectState, env: Env) {
		super(ctx, env);
		ctx.storage.sql.exec(
			`CREATE TABLE IF NOT EXISTS tickets (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at INTEGER NOT NULL)`
		);
		ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS members (user_id TEXT PRIMARY KEY)`);
	}

	/** RPC from the main Worker: allow this member to open one socket with this ticket. */
	async ticket(userId: string, ticket: string): Promise<void> {
		const now = Date.now();
		this.ctx.storage.sql.exec('DELETE FROM tickets WHERE expires_at < ?', now);
		this.ctx.storage.sql.exec(
			'INSERT OR REPLACE INTO tickets (hash, user_id, expires_at) VALUES (?, ?, ?)',
			await sha256(ticket),
			userId,
			now + TICKET_TTL_MS
		);
		this.ctx.storage.sql.exec('INSERT OR IGNORE INTO members (user_id) VALUES (?)', userId);
	}

	/** RPC from the main Worker: tell every open socket that something changed. */
	async publish(event: RoomEvent): Promise<number> {
		let sent = 0;
		for (const ws of this.ctx.getWebSockets()) {
			const a = ws.deserializeAttachment() as Attachment | null;
			if (!a?.userId) continue;
			if (event.t === 'read' && event.u === a.userId) continue;
			try {
				ws.send(JSON.stringify(event));
				sent++;
			} catch {
				/* closed */
			}
		}
		return sent;
	}

	/** RPC from the main Worker: close sockets (all, or one member's) after a block or removal. */
	async kick(userId: string | null): Promise<void> {
		for (const ws of this.ctx.getWebSockets()) {
			const a = ws.deserializeAttachment() as Attachment | null;
			if (userId && a?.userId !== userId) continue;
			try {
				ws.send(JSON.stringify({ t: 'closed' }));
				ws.close(4003, 'closed');
			} catch {
				/* closed */
			}
		}
		if (userId) this.ctx.storage.sql.exec('DELETE FROM members WHERE user_id = ?', userId);
		else this.ctx.storage.sql.exec('DELETE FROM members');
		this.ctx.storage.sql.exec(
			userId ? 'DELETE FROM tickets WHERE user_id = ?' : 'DELETE FROM tickets',
			...(userId ? [userId] : [])
		);
	}

	/** Public: the WebSocket upgrade, forwarded by the Worker's fetch handler. */
	async fetch(request: Request): Promise<Response> {
		if (request.headers.get('upgrade') !== 'websocket')
			return new Response('Expected a WebSocket', { status: 426 });
		const pair = new WebSocketPair();
		const [client, server] = [pair[0], pair[1]];
		this.ctx.acceptWebSocket(server);
		server.serializeAttachment({ userId: null, opened: Date.now() } satisfies Attachment);
		await this.ctx.storage.setAlarm(Date.now() + AUTH_TIMEOUT_MS);
		return new Response(null, { status: 101, webSocket: client });
	}

	async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
		if (typeof raw !== 'string' || raw.length > 512) return ws.close(1009, 'too big');
		let msg: { t?: unknown; ticket?: unknown };
		try {
			msg = JSON.parse(raw);
		} catch {
			return ws.close(1003, 'bad message');
		}
		const a = ws.deserializeAttachment() as Attachment;
		if (!a.userId) {
			if (msg.t !== 'auth' || typeof msg.ticket !== 'string') return ws.close(4001, 'auth');
			const hash = await sha256(msg.ticket);
			const row = this.ctx.storage.sql
				.exec<{ user_id: string }>(
					'DELETE FROM tickets WHERE hash = ? AND expires_at >= ? RETURNING user_id',
					hash,
					Date.now()
				)
				.toArray()[0];
			if (!row) return ws.close(4001, 'auth');
			ws.serializeAttachment({ userId: row.user_id, opened: a.opened } satisfies Attachment);
			ws.send(JSON.stringify({ t: 'ready' }));
			return;
		}
		if (msg.t === 'ping') return ws.send('{"t":"pong"}');
		if (msg.t === 'typing') {
			// Members still in the room only; at most one typing event per member every 2 s.
			const member = this.ctx.storage.sql
				.exec('SELECT 1 FROM members WHERE user_id = ?', a.userId)
				.toArray().length;
			if (!member) return ws.close(4003, 'closed');
			const now = Date.now();
			if (now - (this.lastTyping.get(a.userId) ?? 0) < TYPING_GAP_MS) return;
			this.lastTyping.set(a.userId, now);
			for (const other of this.ctx.getWebSockets()) {
				const o = other.deserializeAttachment() as Attachment | null;
				if (o?.userId && o.userId !== a.userId)
					try {
						other.send(JSON.stringify({ t: 'typing', u: a.userId }));
					} catch {
						/* closed */
					}
			}
		}
	}

	async webSocketClose(ws: WebSocket, code: number): Promise<void> {
		try {
			ws.close(code === 1005 ? 1000 : code, 'bye');
		} catch {
			/* already closed */
		}
	}

	/** Closes sockets that never authenticated. */
	async alarm(): Promise<void> {
		const now = Date.now();
		for (const ws of this.ctx.getWebSockets()) {
			const a = ws.deserializeAttachment() as Attachment | null;
			if (!a?.userId && now - (a?.opened ?? 0) >= AUTH_TIMEOUT_MS) ws.close(4001, 'auth');
		}
	}
}

const ID = /^[0-9A-HJKMNP-TV-Z]{26}$/;

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const url = new URL(request.url);
		const m = /^\/socket\/([0-9A-Z]{26})$/.exec(url.pathname);
		if (!m || !ID.test(m[1]!)) return new Response('Not found', { status: 404 });
		// Browsers always send Origin on WebSocket requests; only Cleed's own pages may connect.
		if (request.headers.get('origin') !== env.APP_ORIGIN)
			return new Response('Forbidden', { status: 403 });
		return env.ROOM.get(env.ROOM.idFromName(m[1]!)).fetch(request);
	}
} satisfies ExportedHandler<Env>;
