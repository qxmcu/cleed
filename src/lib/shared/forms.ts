// Feedback forms (build-spec › Feedback forms): the question types, limits, the checks shared by
// the form builder in the browser and the server, the answer checks, tallies for choice and
// rating questions, and the fixed AI report template.

export const QUESTION_TYPES = ['short', 'long', 'single', 'multi', 'rating'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
	short: 'Short answer',
	long: 'Long answer',
	single: 'One choice',
	multi: 'Several choices',
	rating: 'Rating 1–5'
};

export type Question = {
	/** q1, q2 … by position. Questions are locked once a form has a response, so ids stay stable. */
	id: string;
	type: QuestionType;
	label: string;
	required: boolean;
	/** single and multi only. */
	options?: string[];
};

export const FORM_LIMITS = {
	title: 80,
	intro: 500,
	questions: 15,
	label: 200,
	optionsMin: 2,
	optionsMax: 8,
	option: 80,
	short: 200,
	long: 2000,
	/** Responses kept per form. Also keeps a report's read under 1,000 rows. */
	responses: 500,
	perBuild: 3,
	perOwner: 20,
	/** A report needs this many responses to say anything useful. */
	reportMin: 3
} as const;

type Ok<T> = { ok: true; value: T };
type Fail = { ok: false; error: string };

const isRecord = (v: unknown): v is Record<string, unknown> =>
	!!v && typeof v === 'object' && !Array.isArray(v);
const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

export function parseFormMeta(raw: unknown): Ok<{ title: string; intro: string }> | Fail {
	if (!isRecord(raw)) return { ok: false, error: 'Add a title.' };
	const title = clean(raw.title);
	const intro = typeof raw.intro === 'string' ? raw.intro.trim() : '';
	if (title.length < 3)
		return { ok: false, error: 'Give the form a title of at least 3 characters.' };
	if (title.length > FORM_LIMITS.title)
		return { ok: false, error: `Keep the title under ${FORM_LIMITS.title} characters.` };
	if (intro.length > FORM_LIMITS.intro)
		return { ok: false, error: `Keep the introduction under ${FORM_LIMITS.intro} characters.` };
	return { ok: true, value: { title, intro } };
}

export function parseQuestions(raw: unknown): Ok<Question[]> | Fail {
	if (!Array.isArray(raw) || raw.length === 0)
		return { ok: false, error: 'Add at least one question.' };
	if (raw.length > FORM_LIMITS.questions)
		return { ok: false, error: `A form can have up to ${FORM_LIMITS.questions} questions.` };
	const out: Question[] = [];
	for (const [i, q] of raw.entries()) {
		const n = i + 1;
		if (!isRecord(q)) return { ok: false, error: `Question ${n} is not valid.` };
		const type = q.type as QuestionType;
		if (!QUESTION_TYPES.includes(type))
			return { ok: false, error: `Pick a type for question ${n}.` };
		const label = clean(q.label);
		if (!label) return { ok: false, error: `Write question ${n}.` };
		if (label.length > FORM_LIMITS.label)
			return { ok: false, error: `Keep question ${n} under ${FORM_LIMITS.label} characters.` };
		const question: Question = { id: `q${n}`, type, label, required: q.required === true };
		if (type === 'single' || type === 'multi') {
			const options = Array.isArray(q.options) ? q.options.map(clean).filter(Boolean) : [];
			if (options.length < FORM_LIMITS.optionsMin || options.length > FORM_LIMITS.optionsMax)
				return {
					ok: false,
					error: `Question ${n} needs ${FORM_LIMITS.optionsMin} to ${FORM_LIMITS.optionsMax} options.`
				};
			if (options.some((o) => o.length > FORM_LIMITS.option))
				return {
					ok: false,
					error: `Keep the options in question ${n} under ${FORM_LIMITS.option} characters.`
				};
			if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
				return { ok: false, error: `Question ${n} has the same option twice.` };
			question.options = options;
		}
		out.push(question);
	}
	return { ok: true, value: out };
}

/** single: option index; multi: sorted option indexes; rating: 1–5; short and long: text. */
export type Answer = string | number | number[];
export type Answers = Record<string, Answer>;

/** Checks one response against the form. Unanswered optional questions are left out. */
export function parseAnswers(
	questions: Question[],
	raw: unknown
): Ok<Answers> | (Fail & { question?: string }) {
	if (!isRecord(raw)) return { ok: false, error: 'Answer the questions first.' };
	const out: Answers = {};
	for (const q of questions) {
		const v = raw[q.id];
		const empty =
			v === undefined ||
			v === null ||
			(typeof v === 'string' && !v.trim()) ||
			(Array.isArray(v) && v.length === 0);
		if (empty) {
			if (q.required) return { ok: false, error: `Answer “${q.label}”.`, question: q.id };
			continue;
		}
		const bad = { ok: false as const, error: `Check your answer to “${q.label}”.`, question: q.id };
		if (q.type === 'short' || q.type === 'long') {
			if (typeof v !== 'string') return bad;
			const text = v.trim();
			const max = q.type === 'short' ? FORM_LIMITS.short : FORM_LIMITS.long;
			if (text.length > max)
				return { ok: false, error: `Keep “${q.label}” under ${max} characters.`, question: q.id };
			out[q.id] = text;
		} else if (q.type === 'rating') {
			if (typeof v !== 'number' || !Number.isInteger(v) || v < 1 || v > 5) return bad;
			out[q.id] = v;
		} else if (q.type === 'single') {
			if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= q.options!.length)
				return bad;
			out[q.id] = v;
		} else {
			if (!Array.isArray(v)) return bad;
			const picked = [...new Set(v)];
			if (
				picked.some(
					(i) => typeof i !== 'number' || !Number.isInteger(i) || i < 0 || i >= q.options!.length
				)
			)
				return bad;
			out[q.id] = (picked as number[]).sort((a, b) => a - b);
		}
	}
	return { ok: true, value: out };
}

export type Tally = {
	id: string;
	label: string;
	type: QuestionType;
	answered: number;
	/** single and multi: one count per option, in the form's order. */
	counts?: { option: string; count: number }[];
	/** rating: counts for 1–5 and the average (one decimal), null with no answers. */
	ratings?: number[];
	average?: number | null;
};

/** Counts for choice and rating questions; text questions report how many answered. */
export function tally(questions: Question[], responses: Answers[]): Tally[] {
	return questions.map((q) => {
		const values = responses.map((r) => r[q.id]).filter((v) => v !== undefined);
		const base = { id: q.id, label: q.label, type: q.type, answered: values.length };
		if (q.type === 'single' || q.type === 'multi') {
			const counts = q.options!.map((option) => ({ option, count: 0 }));
			for (const v of values)
				for (const i of Array.isArray(v) ? v : [v])
					if (typeof i === 'number' && counts[i]) counts[i].count += 1;
			return { ...base, counts };
		}
		if (q.type === 'rating') {
			const ratings = [0, 0, 0, 0, 0];
			let sum = 0;
			for (const v of values)
				if (typeof v === 'number' && v >= 1 && v <= 5) {
					ratings[v - 1]! += 1;
					sum += v;
				}
			const n = ratings.reduce((a, b) => a + b, 0);
			return { ...base, ratings, average: n ? Math.round((sum / n) * 10) / 10 : null };
		}
		return base;
	});
}

/** The fixed report template the AI fills in. Choice and rating counts come from tally(). */
export type ReportBody = {
	summary: string;
	liked: string[];
	problems: string[];
	fixes: string[];
	nextSteps: string[];
};

export const REPORT_SECTIONS: {
	key: Exclude<keyof ReportBody, 'summary'>;
	title: string;
	max: number;
}[] = [
	{ key: 'liked', title: 'What people liked', max: 5 },
	{ key: 'problems', title: 'Top problems', max: 5 },
	{ key: 'fixes', title: 'Requested fixes', max: 5 },
	{ key: 'nextSteps', title: 'Suggested next steps', max: 3 }
];

export const REPORT_SUMMARY_WORDS = 90;
const ITEM_MAX = 200;

/** Schema check for the model's reply: anything off means no report. */
export function parseReport(raw: unknown): ReportBody | null {
	let value: unknown = raw;
	if (typeof raw === 'string') {
		try {
			value = JSON.parse(raw);
		} catch {
			return null;
		}
	}
	if (!isRecord(value)) return null;
	const noMarkup = (s: string) => !/<[a-z/!]/i.test(s);
	const summary =
		typeof value.summary === 'string' ? value.summary.replace(/\s+/g, ' ').trim() : '';
	if (!summary || summary.split(' ').length > REPORT_SUMMARY_WORDS || !noMarkup(summary))
		return null;
	const list = (v: unknown, max: number): string[] | null => {
		if (v === undefined) return [];
		if (!Array.isArray(v)) return null;
		const items = v
			.filter((x): x is string => typeof x === 'string')
			.map((x) => x.replace(/\s+/g, ' ').trim())
			.filter(Boolean);
		if (items.length !== v.length || items.some((x) => x.length > ITEM_MAX || !noMarkup(x)))
			return null;
		return items.slice(0, max);
	};
	const liked = list(value.liked, 5);
	const problems = list(value.problems, 5);
	const fixes = list(value.fixes, 5);
	const nextSteps = list(value.next_steps ?? value.nextSteps, 3);
	if (!liked || !problems || !fixes || !nextSteps) return null;
	return { summary, liked, problems, fixes, nextSteps };
}

/** Starting points in the builder; every question stays editable. */
export const FORM_TEMPLATES: { id: string; name: string; questions: Omit<Question, 'id'>[] }[] = [
	{
		id: 'first-impressions',
		name: 'First impressions',
		questions: [
			{ type: 'rating', label: 'How useful is this to you?', required: true },
			{ type: 'long', label: 'What did you like most?', required: false },
			{ type: 'long', label: 'What confused you or got in the way?', required: false },
			{
				type: 'single',
				label: 'Would you use it again?',
				required: true,
				options: ['Yes', 'Maybe', 'No']
			}
		]
	},
	{
		id: 'what-to-fix',
		name: 'What to fix next',
		questions: [
			{
				type: 'multi',
				label: 'Which of these should be fixed first?',
				required: true,
				options: ['Speed', 'Design', 'Bugs', 'Missing features', 'Docs']
			},
			{ type: 'long', label: 'Describe the biggest problem you hit.', required: false },
			{ type: 'short', label: 'One feature you would add', required: false }
		]
	},
	{
		id: 'blank',
		name: 'Blank form',
		questions: [{ type: 'long', label: 'What do you think?', required: false }]
	}
];
