import { env } from 'cloudflare:workers';
import { error } from '@sveltejs/kit';
import { legalDoc } from '#lib/server/legal.ts';
import { transparencyReport, type MonthReport } from '#lib/server/legal/transparency.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const doc = legalDoc('transparency');
	if (!doc) error(404, { code: 'not_found', message: 'This page wandered off.' });
	const months: MonthReport[] | null = await transparencyReport(env).catch(() => null);
	return { doc, months };
};
