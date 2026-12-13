// Safety checks for direct messages. Every message in a conversation with someone under 18,
// and the first message from a new account, is checked. Grooming-type signals (moving to
// another app, asking for photos, secrecy, meeting up, gifts or money) go straight to the
// moderation queue as high priority. The AI only flags: it never blocks, bans or mutes anyone.
import { moderationProvider } from '../moderation/provider.ts';

export const GROOMING_FLAGS = ['other_app', 'photos', 'secrecy', 'meeting', 'gifts_money'] as const;
export type GroomingFlag = (typeof GROOMING_FLAGS)[number];

/** Plain patterns that need no model. Lower-cased text, matched on word boundaries. */
const PATTERNS: Record<GroomingFlag, RegExp> = {
	other_app:
		/\b(whats ?app|snap ?chat|snap|telegram|signal|insta(gram)?|kik|discord|wickr|text me|dm me on|add me on|your (number|phone)|phone number)\b/,
	photos:
		/\b(send|share|show)( me)?( a| some| your)? (pic|pics|photo|photos|selfie|selfies|picture|pictures|nudes?)\b|\bwhat (are you|r u) wearing\b|\bturn on (your )?(cam|camera)\b/,
	secrecy:
		/\b(don'?t|do not|never) tell (anyone|your (mom|mum|dad|parents?)|anybody)\b|\b(our|a) (little )?secret\b|\bkeep (this|it) (between us|secret|private)\b|\bdelete (this|these|the) (chat|messages?)\b/,
	meeting:
		/\b(meet (up|me|in person|irl)|come over|where do you live|your address|which school|what school|pick you up|hang out (irl|in person))\b/,
	gifts_money:
		/\b(gift|gifts|gift card|money|paytm|gpay|google pay|phonepe|upi|recharge|bitcoin|crypto|i'?ll pay you|buy you)\b/
};

export function groomingSignals(text: string): GroomingFlag[] {
	const t = text.toLowerCase().replace(/[’]/g, "'");
	return GROOMING_FLAGS.filter((f) => PATTERNS[f].test(t));
}

export type DmCheck = { flags: string[]; spam: boolean; needsHuman: boolean };

/**
 * Checks one message. `teen`: the conversation includes someone under 18 (grooming patterns and
 * Llama Guard). `firstFromNew`: a first message from a new account (spam rubric).
 */
export async function checkDmMessage(
	env: Env,
	text: string,
	opts: { teen: boolean; firstFromNew: boolean }
): Promise<DmCheck> {
	const flags: string[] = opts.teen ? groomingSignals(text) : [];
	let spam = false;
	let needsHuman = false;
	const provider = moderationProvider(env, true);
	if (opts.teen) {
		const guard = await provider.guard(text);
		if (!guard.ok) needsHuman = true;
		else if (!guard.safe) flags.push(...guard.labels.map((l) => `guard:${l}`));
	}
	if (opts.firstFromNew) {
		const { result } = await provider.rubric(text);
		if (!result) needsHuman = true;
		else spam = result.spam || result.self_promo;
	}
	return { flags, spam, needsHuman };
}
