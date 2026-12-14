// Parent verification (build-spec › Teen path and consent: "the verification step (the chosen
// Rule 10 method)"). DPDP Rule 10 asks for verifiable consent from a parent who is an identifiable
// adult. The method is not chosen yet, so only a development stub exists.
//
// TODO(rule-10): pick the provider (for example a DigiLocker age token or a verified-adult
// service), add its adapter here, and set PARENT_VERIFIER. Until then teen sign-up stays off in
// production (TEEN_SIGNUP_ENABLED=false) and the stub refuses to run there.

export type VerificationInput = Record<string, unknown>;
export type VerificationResult =
	{ ok: true; method: string; reference: string | null } | { ok: false; message: string };

export interface ParentVerifier {
	/** Stored with the consent record as its method. */
	readonly method: string;
	/** What the parent page shows for this step. */
	readonly label: string;
	readonly description: string;
	verify(env: Env, input: VerificationInput): Promise<VerificationResult>;
}

/** Development only: records that the step ran, without checking anything. */
export const stubVerifier: ParentVerifier = {
	method: 'stub_dev',
	label: 'Confirm you are an adult (test step)',
	description:
		'In the finished site, this step checks that you are an adult with a verification service. This test version only records that you continued.',
	async verify(env, input) {
		if (env.APP_ENV === 'production')
			return { ok: false, message: 'Parent verification is not available yet.' };
		if (input.confirmed !== true) return { ok: false, message: 'Complete the verification step.' };
		return { ok: true, method: this.method, reference: null };
	}
};

/** Production stand-in while no provider exists: no "test" wording, and it never approves. */
export const unavailableVerifier: ParentVerifier = {
	method: 'unavailable',
	label: 'Confirm you are an adult',
	description:
		'Online adult verification isn’t available yet, so this request can’t be approved right now.',
	async verify() {
		return { ok: false, message: 'Parent verification is not available yet.' };
	}
};

export function parentVerifier(env: Env): ParentVerifier {
	return env.APP_ENV === 'production' ? unavailableVerifier : stubVerifier;
}
