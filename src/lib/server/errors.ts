// One error shape for the whole API: { error: { code, message } } with the right status.
// An error about one input can name it in `field` so the form can point at it; an error about
// several lists them in `issues`, one per field.
export type ErrorIssue = { field: string; message: string };
export type ErrorBody = {
	error: {
		code: string;
		message: string;
		errorId?: string;
		field?: string;
		issues?: ErrorIssue[];
	};
};

export class ApiError extends Error {
	constructor(
		readonly status: number,
		readonly code: string,
		message: string,
		readonly headers: Record<string, string> = {},
		readonly field?: string,
		readonly issues?: ErrorIssue[]
	) {
		super(message);
	}
}

export const errors = {
	badRequest: (message = 'That request was not valid.', code = 'bad_request') =>
		new ApiError(400, code, message),
	unauthorized: () => new ApiError(401, 'signed_out', 'Sign in to do that.'),
	forbidden: (message = "You don't have access to this.") =>
		new ApiError(403, 'forbidden', message),
	csrf: () => new ApiError(403, 'csrf', 'This page is out of date. Reload and try again.'),
	notFound: () => new ApiError(404, 'not_found', 'This page wandered off.'),
	tooManyRequests: (retryAfterSeconds = 30) =>
		new ApiError(
			429,
			'rate_limited',
			`You're going a bit fast. Try again in ${retryAfterSeconds} seconds.`,
			{ 'Retry-After': String(retryAfterSeconds) }
		)
};

export function errorBody(code: string, message: string, errorId?: string): ErrorBody {
	return { error: errorId ? { code, message, errorId } : { code, message } };
}

/** Turns anything thrown into a safe JSON response; never leaks internals. */
export function toErrorResponse(err: unknown, errorId: string): Response {
	if (err instanceof ApiError) {
		const body = errorBody(err.code, err.message);
		if (err.field) body.error.field = err.field;
		if (err.issues?.length) body.error.issues = err.issues;
		return Response.json(body, {
			status: err.status,
			headers: err.headers
		});
	}
	console.error(JSON.stringify({ level: 'error', errorId, message: String(err) }));
	return Response.json(
		errorBody('internal', "Something broke on our side. It's been logged.", errorId),
		{ status: 500 }
	);
}
