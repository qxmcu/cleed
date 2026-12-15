// Worker secrets (set in the Cloudflare dashboard or with `wrangler secret put`, never in
// wrangler.jsonc) and dev-only settings, merged into the generated Env type.
interface __BaseEnv_Env {
	GITHUB_CLIENT_ID: string;
	GITHUB_CLIENT_SECRET: string;
	GOOGLE_CLIENT_ID: string;
	GOOGLE_CLIENT_SECRET: string;
	DISCORD_CLIENT_ID: string;
	DISCORD_CLIENT_SECRET: string;
	GITLAB_CLIENT_ID: string;
	GITLAB_CLIENT_SECRET: string;
	TELEGRAM_BOT_TOKEN: string;
	TELEGRAM_BOT_USERNAME: string;
	TELEGRAM_WEBHOOK_SECRET: string;
	TURNSTILE_SITE_KEY: string;
	TURNSTILE_SECRET_KEY: string;
	/** P-256 private key as a JWK (JSON). The public key is derived from it. */
	VAPID_PRIVATE_KEY: string;
	/** Shared with GitHub Actions: signs scheduled-job calls to /api/jobs/*. */
	JOBS_HMAC_KEY: string;
	UPLOADS_ENABLED: string;
	/** "true" opens sign-up for 14–17 year olds (parent consent). Off in production until email works. */
	TEEN_SIGNUP_ENABLED?: string;
	/** "true" opens /c/new to Builders with 100+ karma and 30+ days (admins can always create). */
	COMMUNITY_CREATE_OPEN?: string;
	VAPID_SUBJECT: string;
	/** The cleed-dm Worker's DmRoom Durable Objects (live delivery and typing for direct messages). */
	DM_ROOM?: DurableObjectNamespace<import('../workers/dm/room.ts').DmRoom>;
	/** WebSocket origin of the cleed-dm Worker, e.g. wss://cleed-dm.qxmcu.workers.dev (the relay keeps its workers.dev address). */
	DM_SOCKET_ORIGIN?: string;
	/** R2 bucket for images. Not bound in production (R2 needs a card); B2 is used instead. */
	MEDIA?: R2Bucket;
	/** Cookie-less origin the Worker serves images from (https://media.cleed.fyi). Unset: no uploads. */
	MEDIA_ORIGIN?: string;
	/** Backblaze B2 (S3-compatible API): an application key scoped to the one private bucket. */
	B2_KEY_ID?: string;
	B2_APP_KEY?: string;
	B2_BUCKET?: string;
	/** The bucket's S3 endpoint host, e.g. s3.eu-central-003.backblazeb2.com. */
	B2_ENDPOINT?: string;
	B2_REGION?: string;
	/**
	 * Development and tests only: every outside service (OAuth providers, GitHub/GitLab APIs,
	 * Turnstile, Telegram, Discord, push services) is reached through this local stub server.
	 * Ignored unless APP_ENV is "development".
	 */
	STUB_ORIGIN?: string;
}

interface Env {
	/** Resend API key (Worker secret). With EMAIL_MODE "resend", account and security email goes out through Resend. */
	RESEND_API_KEY?: string;
	/** Sender for account email; defaults to "cleed. <noreply@cleed.fyi>". */
	EMAIL_FROM?: string;
	SAFE_BROWSING_KEY?: string;
	/** GIPHY API key for GIF search (comments and chats). Unset: only the Cleed GIF set. */
	GIPHY_API_KEY?: string;
	CF_ANALYTICS_TOKEN?: string;
	CF_ACCOUNT_ID?: string;
	CF_D1_DATABASE_ID?: string;
	GROQ_MODERATION_ENABLED?: string;
	GROQ_API_KEY?: string;
	MODERATION_DISCORD_WEBHOOK?: string;
}
