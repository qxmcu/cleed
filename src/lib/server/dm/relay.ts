// Calls to the cleed-dm Worker's DmRoom (live delivery). Failures are logged and ignored:
// clients that miss a ping catch up on their next poll or reconnect.
import type { RoomEvent } from '../../../../workers/dm/room.ts';
import { randomToken } from '../keys.ts';

function room(env: Env, conversationId: string) {
	if (!env.DM_ROOM) return null;
	return env.DM_ROOM.get(env.DM_ROOM.idFromName(conversationId));
}

function logFailure(event: string, e: unknown) {
	console.error(JSON.stringify({ level: 'warn', event, message: String(e) }));
}

export async function publish(env: Env, conversationId: string, event: RoomEvent) {
	try {
		await room(env, conversationId)?.publish(event);
	} catch (e) {
		logFailure('dm_relay_publish', e);
	}
}

export async function kick(env: Env, conversationId: string, userId: string | null) {
	try {
		await room(env, conversationId)?.kick(userId);
	} catch (e) {
		logFailure('dm_relay_kick', e);
	}
}

/** A one-time socket ticket, or null when the relay isn't available (the client polls). */
export async function socketTicket(env: Env, conversationId: string, userId: string) {
	const stub = room(env, conversationId);
	if (!stub || !env.DM_SOCKET_ORIGIN) return null;
	const ticket = randomToken(24);
	try {
		await stub.ticket(userId, ticket);
	} catch (e) {
		logFailure('dm_relay_ticket', e);
		return null;
	}
	return { url: `${env.DM_SOCKET_ORIGIN.replace(/\/$/, '')}/socket/${conversationId}`, ticket };
}
