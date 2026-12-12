// Telegram Bot API and Discord webhook senders (build-spec › Notifications).
import { outboundFetch } from '../outbound.ts';

export type ChatResult = { ok: true } | { ok: false; blocked: boolean };

export async function sendTelegram(env: Env, chatId: string, text: string): Promise<ChatResult> {
	const res = await outboundFetch(
		env,
		`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`,
		{
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } })
		}
	).catch(() => null);
	if (res?.ok) return { ok: true };
	// 403: the member blocked the bot or left the chat.
	return { ok: false, blocked: res?.status === 403 };
}

/** Only webhooks on discord.com are accepted (build-spec › Discord). */
export const DISCORD_WEBHOOK =
	/^https:\/\/discord\.com\/api\/webhooks\/\d{5,25}\/[A-Za-z0-9_-]{20,100}$/;

export async function sendDiscord(
	env: Env,
	webhookUrl: string,
	content: string
): Promise<ChatResult> {
	if (!DISCORD_WEBHOOK.test(webhookUrl)) return { ok: false, blocked: true };
	const res = await outboundFetch(env, `${webhookUrl}?wait=false`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
		redirect: 'manual'
	}).catch(() => null);
	if (res && res.status >= 200 && res.status < 300) return { ok: true };
	return { ok: false, blocked: res?.status === 404 || res?.status === 401 || res?.status === 403 };
}

/** Registers the bot's webhook once (Telegram keeps it until changed). */
export async function registerTelegramWebhook(env: Env): Promise<boolean> {
	const res = await outboundFetch(
		env,
		`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`,
		{
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				url: `${env.PUBLIC_ORIGIN}/api/telegram/webhook`,
				secret_token: env.TELEGRAM_WEBHOOK_SECRET,
				allowed_updates: ['message'],
				drop_pending_updates: true
			})
		}
	).catch(() => null);
	return !!res?.ok;
}
