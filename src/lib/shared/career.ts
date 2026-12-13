// Career profile catalog (build-spec › Career profile): sections, their option lists and the
// limits both the browser forms and the server check.

export const CAREER_KINDS = [
	'experience',
	'education',
	'certification',
	'skill',
	'award',
	'volunteering',
	'language',
	'course'
] as const;
export type CareerKind = (typeof CAREER_KINDS)[number];

/** Display order on the profile (build-spec › How it shows on the profile). */
export const SECTION_LABELS: Record<CareerKind, string> = {
	experience: 'Experience',
	education: 'Education',
	certification: 'Licences and certifications',
	skill: 'Skills',
	award: 'Honours and awards',
	volunteering: 'Volunteering',
	language: 'Languages',
	course: 'Courses'
};

export const EMPLOYMENT_TYPES = [
	['full_time', 'Full-time'],
	['part_time', 'Part-time'],
	['internship', 'Internship'],
	['freelance', 'Freelance'],
	['self_employed', 'Self-employed'],
	['contract', 'Contract'],
	['apprenticeship', 'Apprenticeship']
] as const;
export const LOCATION_TYPES = [
	['on_site', 'On-site'],
	['hybrid', 'Hybrid'],
	['remote', 'Remote']
] as const;
export const CAUSES = [
	['education', 'Education'],
	['environment', 'Environment'],
	['health', 'Health'],
	['tech_for_good', 'Tech for good'],
	['other', 'Other']
] as const;
export const PROFICIENCIES = [
	['elementary', 'Elementary'],
	['limited_working', 'Limited working'],
	['professional_working', 'Professional working'],
	['full_professional', 'Full professional'],
	['native', 'Native or bilingual']
] as const;
export const SKILL_LEVELS = [
	['learning', 'Learning'],
	['comfortable', 'Comfortable'],
	['advanced', 'Advanced'],
	['expert', 'Expert']
] as const;
export const VISIBILITIES = [
	['public', 'Public'],
	['members', 'Members only'],
	['only_me', 'Only me']
] as const;
export type Visibility = (typeof VISIBILITIES)[number][0];

export const MAX_SKILLS = 5;
export const MAX_DESCRIPTION = 2000;
export const MAX_MEDIA_LINKS = 3;
export const MAX_LINKED_BUILDS = 6;
export const MAX_IMPORT = 300;
export const TITLE_MAX = 120;
export const ORG_MAX = 120;

export type CareerDetails = {
	employmentType?: string;
	location?: string;
	locationType?: string;
	skills?: string[];
	mediaLinks?: string[];
	degree?: string;
	field?: string;
	grade?: string;
	activities?: string;
	noExpiry?: boolean;
	credentialId?: string;
	credentialUrl?: string;
	cause?: string;
	associatedWith?: string;
	proficiency?: string;
	level?: string;
	number?: string;
};

/** What the browser sends to create or edit an entry (and what LinkedIn import produces). */
export type CareerInput = {
	kind: CareerKind;
	title: string;
	organisation?: string | null;
	start?: string | null; // YYYY-MM
	end?: string | null; // YYYY-MM
	current?: boolean;
	description?: string | null;
	visibility?: Visibility;
	details?: CareerDetails;
	builds?: string[];
	importHash?: string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function monthLabel(ym: string): string {
	const [y, m] = ym.split('-');
	return `${MONTHS[Number(m) - 1] ?? ''} ${y}`.trim();
}

/** "Jun 2026 – Present · 7 mos" (both months count, as LinkedIn shows it). */
export function durationLabel(
	start: string | null,
	end: string | null,
	current: boolean,
	now = new Date()
): string {
	if (!start) return end ? monthLabel(end) : '';
	const to = current || !end ? null : end;
	const range = `${monthLabel(start)} – ${to ? monthLabel(to) : current ? 'Present' : ''}`.trim();
	const [sy, sm] = start.split('-').map(Number) as [number, number];
	const [ey, em] = to
		? (to.split('-').map(Number) as [number, number])
		: [now.getUTCFullYear(), now.getUTCMonth() + 1];
	const months = (ey - sy) * 12 + (em - sm) + 1;
	if (!to && !current) return range.replace(/ –$/, '');
	if (months <= 0) return range;
	const y = Math.floor(months / 12);
	const mo = months % 12;
	const parts = [y ? `${y} yr${y > 1 ? 's' : ''}` : '', mo ? `${mo} mo${mo > 1 ? 's' : ''}` : ''];
	return `${range} · ${parts.filter(Boolean).join(' ')}`;
}
