// Feedback form rules: question and answer checks, tallies and the AI report schema.
import { describe, expect, it } from 'vitest';
import {
	FORM_LIMITS,
	FORM_TEMPLATES,
	parseAnswers,
	parseFormMeta,
	parseQuestions,
	parseReport,
	tally,
	type Question
} from '#lib/shared/forms.ts';

const qs = (raw: unknown[]) => {
	const r = parseQuestions(raw);
	if (!r.ok) throw new Error(r.error);
	return r.value;
};

describe('form title and questions', () => {
	it('needs a title of 3 to 80 characters', () => {
		expect(parseFormMeta({ title: 'ab' }).ok).toBe(false);
		expect(parseFormMeta({ title: 'x'.repeat(81) }).ok).toBe(false);
		expect(parseFormMeta({ title: '  Tally   feedback ', intro: ' Hi ' })).toEqual({
			ok: true,
			value: { title: 'Tally feedback', intro: 'Hi' }
		});
	});

	it('numbers questions by position and checks types, labels and options', () => {
		const out = qs([
			{ type: 'rating', label: 'Useful?', required: true },
			{ type: 'single', label: 'Again?', options: ['Yes', ' No '] }
		]);
		expect(out).toEqual([
			{ id: 'q1', type: 'rating', label: 'Useful?', required: true },
			{ id: 'q2', type: 'single', label: 'Again?', required: false, options: ['Yes', 'No'] }
		]);
		expect(parseQuestions([]).ok).toBe(false);
		expect(parseQuestions([{ type: 'essay', label: 'x' }]).ok).toBe(false);
		expect(parseQuestions([{ type: 'short', label: '' }]).ok).toBe(false);
		expect(parseQuestions([{ type: 'single', label: 'x', options: ['one'] }]).ok).toBe(false);
		expect(parseQuestions([{ type: 'multi', label: 'x', options: ['a', 'A'] }]).ok).toBe(false);
		expect(
			parseQuestions([
				{ type: 'multi', label: 'x', options: Array.from({ length: 9 }, (_, i) => `o${i}`) }
			]).ok
		).toBe(false);
		expect(
			parseQuestions(
				Array.from({ length: FORM_LIMITS.questions + 1 }, () => ({ type: 'short', label: 'q' }))
			).ok
		).toBe(false);
	});

	it('every template passes the same checks', () => {
		for (const t of FORM_TEMPLATES) expect(parseQuestions(t.questions).ok).toBe(true);
	});
});

describe('answers', () => {
	const form: Question[] = qs([
		{ type: 'short', label: 'Name it', required: true },
		{ type: 'long', label: 'Liked' },
		{ type: 'single', label: 'Again?', options: ['Yes', 'Maybe', 'No'] },
		{ type: 'multi', label: 'Fix', options: ['Speed', 'Design', 'Bugs'] },
		{ type: 'rating', label: 'Useful' }
	]);

	it('keeps valid answers and leaves out unanswered optional ones', () => {
		expect(parseAnswers(form, { q1: ' Tally ', q3: 0, q4: [2, 0, 2], q5: 4, q2: '' })).toEqual({
			ok: true,
			value: { q1: 'Tally', q3: 0, q4: [0, 2], q5: 4 }
		});
	});

	it('refuses a missing required answer and out-of-range choices', () => {
		expect(parseAnswers(form, {})).toMatchObject({ ok: false, question: 'q1' });
		expect(parseAnswers(form, { q1: 'x', q3: 3 })).toMatchObject({ ok: false, question: 'q3' });
		expect(parseAnswers(form, { q1: 'x', q4: [5] })).toMatchObject({ ok: false, question: 'q4' });
		expect(parseAnswers(form, { q1: 'x', q5: 6 })).toMatchObject({ ok: false, question: 'q5' });
		expect(parseAnswers(form, { q1: 'x', q5: 2.5 })).toMatchObject({ ok: false, question: 'q5' });
		expect(parseAnswers(form, { q1: 'x'.repeat(FORM_LIMITS.short + 1) })).toMatchObject({
			ok: false,
			question: 'q1'
		});
		expect(parseAnswers(form, 'nope')).toMatchObject({ ok: false });
	});

	it('tallies choices and ratings, and counts text answers', () => {
		const t = tally(form, [
			{ q1: 'a', q3: 0, q4: [0, 1], q5: 5 },
			{ q1: 'b', q3: 0, q4: [1], q5: 3 },
			{ q1: 'c', q3: 2 }
		]);
		expect(t[0]).toMatchObject({ id: 'q1', answered: 3 });
		expect(t[2]!.counts).toEqual([
			{ option: 'Yes', count: 2 },
			{ option: 'Maybe', count: 0 },
			{ option: 'No', count: 1 }
		]);
		expect(t[3]!.counts!.map((c) => c.count)).toEqual([1, 2, 0]);
		expect(t[4]).toMatchObject({ answered: 2, ratings: [0, 0, 1, 0, 1], average: 4 });
		expect(tally(form, [])[4]).toMatchObject({ answered: 0, average: null });
	});
});

describe('AI report schema', () => {
	const good = {
		summary: 'People like the idea but the setup is slow.',
		liked: ['Clean design'],
		problems: ['Setup takes too long'],
		fixes: ['Add a quick start'],
		next_steps: ['Write a 2-minute setup guide']
	};

	it('accepts the template and trims lists to their limits', () => {
		expect(parseReport(JSON.stringify(good))).toEqual({
			summary: good.summary,
			liked: good.liked,
			problems: good.problems,
			fixes: good.fixes,
			nextSteps: good.next_steps
		});
		expect(
			parseReport({ ...good, liked: Array.from({ length: 9 }, (_, i) => `x${i}`) })!.liked
		).toHaveLength(5);
	});

	it('anything else means no report', () => {
		expect(parseReport('not json')).toBeNull();
		expect(parseReport({ ...good, summary: '' })).toBeNull();
		expect(parseReport({ ...good, summary: 'word '.repeat(100) })).toBeNull();
		expect(parseReport({ ...good, liked: 'Clean design' })).toBeNull();
		expect(parseReport({ ...good, problems: [3] })).toBeNull();
		expect(parseReport({ ...good, fixes: ['<script>x</script>'] })).toBeNull();
		expect(parseReport({ ...good, liked: ['x'.repeat(201)] })).toBeNull();
	});
});
