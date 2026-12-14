import { LLAMA_GUARD_MODEL, parseGuardOutput, type GuardResult } from './llamaguard.ts';
import { parseRubric, rubricMessages, type CommunityRule, type Rubric } from './policy.ts';

export const RUBRIC_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
const GROQ_MODEL = 'llama-3.1-8b-instant';

export interface ModerationProvider {
	guard(text: string): Promise<GuardResult>;
	rubric(
		text: string,
		guidance?: string,
		communityRules?: CommunityRule[]
	): Promise<{ model: string; result: Rubric | null }>;
}

export const moderationProviders = new WeakMap<Env, ModerationProvider>();

const safe: GuardResult = { ok: true, safe: true, labels: [] };
const empty: Rubric = {
	spam: false,
	zero_effort: false,
	self_promo: false,
	personal_attack: false,
	wrong_flair: null,
	mature: false,
	doxxing: false,
	confidence: 1,
	reason: 'No concern detected.'
};

export function deterministicModerationProvider(
	fixtures: Record<string, Partial<Rubric>> = {}
): ModerationProvider {
	return {
		guard: async () => safe,
		rubric: async (text) => ({
			model: 'deterministic-mock',
			result: {
				...empty,
				...Object.entries(fixtures).find(([sample]) => text.includes(sample))?.[1]
			}
		})
	};
}

const localProvider = deterministicModerationProvider();

function workersProvider(env: Env): ModerationProvider {
	const run = (model: string, data: unknown) =>
		env.AI.run(model as Parameters<Ai['run']>[0], data as never);
	return {
		async guard(text) {
			try {
				return parseGuardOutput(
					await run(LLAMA_GUARD_MODEL, {
						messages: [{ role: 'user', content: text.slice(0, 8000) }]
					})
				);
			} catch {
				return { ok: false, reason: 'Safety model unavailable.' };
			}
		},
		async rubric(text, guidance, communityRules) {
			const messages = rubricMessages(text, guidance, communityRules);
			try {
				const response = (await run(RUBRIC_MODEL, {
					messages,
					max_tokens: 256,
					temperature: 0,
					response_format: { type: 'json_object' }
				})) as { response?: unknown };
				return { model: RUBRIC_MODEL, result: parseRubric(response.response) };
			} catch {
				if (env.GROQ_MODERATION_ENABLED !== 'true' || !env.GROQ_API_KEY) {
					return { model: RUBRIC_MODEL, result: null };
				}
			}
			try {
				const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
					method: 'POST',
					headers: {
						authorization: 'Bearer ' + env.GROQ_API_KEY,
						'content-type': 'application/json'
					},
					body: JSON.stringify({
						model: GROQ_MODEL,
						messages,
						temperature: 0,
						max_completion_tokens: 256,
						response_format: { type: 'json_object' }
					}),
					signal: AbortSignal.timeout(3000)
				});
				const data = response.ok
					? await response.json<{ choices?: { message?: { content?: unknown } }[] }>()
					: null;
				return { model: GROQ_MODEL, result: parseRubric(data?.choices?.[0]?.message?.content) };
			} catch {
				return { model: GROQ_MODEL, result: null };
			}
		}
	};
}

export function moderationProvider(env: Env, production: boolean): ModerationProvider {
	return (
		moderationProviders.get(env) ??
		(production && env.APP_ENV === 'production' ? workersProvider(env) : localProvider)
	);
}
