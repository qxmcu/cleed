// Prints SQL that fills a fresh database with realistic demo data:
// Indian student builders, builds, devlogs, discussions, feedback, career entries and news.
// Usage: node scripts/seed.ts > .wrangler/seed.sql   (see `pnpm db:seed:local`)
// Demo data only. Never run against production.
import { ulid } from '../src/lib/shared/ulid.ts';

let state = 20261212;
function rand() {
	// mulberry32: deterministic, so the seed is the same every run
	state = (state + 0x6d2b79f5) | 0;
	let t = Math.imul(state ^ (state >>> 15), 1 | state);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
const id = (time: number) =>
	ulid(time, (b) => b.forEach((_, i) => (b[i] = Math.floor(rand() * 256))));

const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ago = (ms: number) => NOW - ms;

const out: string[] = [];
const q = (v: unknown): string => {
	if (v === null || v === undefined) return 'NULL';
	if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
	if (typeof v === 'boolean') return v ? '1' : '0';
	if (typeof v === 'object') return q(JSON.stringify(v));
	return `'${String(v).replaceAll("'", "''")}'`;
};
function insert(table: string, row: Record<string, unknown>) {
	const cols = Object.keys(row);
	out.push(
		`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => q(row[c])).join(', ')});`
	);
}
const escapeHtml = (s: string) =>
	s
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');
// Demo-only stand-in for the real write-time Markdown renderer (Phase 2).
const toHtml = (md: string) =>
	md
		.split(/\n{2,}/)
		.map((p) => `<p>${escapeHtml(p).replaceAll('\n', '<br>')}</p>`)
		.join('');

// ── People ───────────────────────────────────────────────────────────
const people = [
	[
		'asha_builds',
		'Asha R.',
		'Thiruvananthapuram',
		'I build small tools for big monsoons',
		'github'
	],
	['nikhil_p', 'Nikhil P.', 'Tiruchirappalli', 'Hostel-scale software, mostly', 'github'],
	['meerak', 'Meera K.', 'Kochi', 'Malayalam input methods and type tools', 'gitlab'],
	['rohan_m', 'Rohan M.', 'Pune', 'Product designer who ships', 'google'],
	['devika_n', 'Devika N.', 'Kochi', 'Transit data nerd', 'github'],
	['arjun_v', 'Arjun V.', 'Bengaluru', 'Lab tools in TypeScript', 'github'],
	['priya_s', 'Priya S.', 'Chennai', 'Open-source maintainer, CS undergrad', 'github'],
	['fathima_z', 'Fathima Z.', 'Kozhikode', 'Game dev club lead', 'discord'],
	['karthik_s', 'Karthik S.', 'Coimbatore', 'Embedded + solar hobbyist', 'gitlab'],
	['ananya_i', 'Ananya I.', 'Hyderabad', 'Learning to ship one thing a week', 'google'],
	['sreehari_t', 'Sreehari T.', 'Thrissur', 'Sanskrit + NLP side quests', 'github'],
	['aditya_g', 'Aditya G.', 'Delhi', 'Startups, mostly failing ones', 'discord']
] as const;

const users = people.map(([handle, name, city, oneLiner, provider], i) => {
	const created = ago((90 - i * 6) * DAY);
	const u = {
		id: id(created),
		handle,
		display_name: name,
		one_liner: oneLiner,
		city,
		links: [{ kind: 'github', url: `https://github.com/${handle}` }],
		open_to: i % 3 === 0 ? ['collabs'] : i % 3 === 1 ? ['collabs', 'work'] : [],
		birth_ym: `${2003 + (i % 4)}-0${1 + (i % 9)}`,
		age_band: '18+',
		status: 'active',
		role: 'member',
		is_builder: provider === 'github' || provider === 'gitlab' ? 1 : 0,
		builder_method: provider === 'github' || provider === 'gitlab' ? provider : null,
		karma: Math.floor(rand() * 400),
		craft_rank: pick(['apprentice', 'maker', 'maker', 'craftsperson']),
		theme: 'system',
		terms_version: '1.0',
		privacy_version: '1.0',
		onboarding_step: 6,
		created_at: created
	};
	insert('users', u);
	insert('identities', {
		id: id(created),
		user_id: u.id,
		provider,
		provider_user_id: String(100000 + i),
		provider_handle: handle,
		email_enc: null,
		email_verified: 1,
		linked_at: created,
		created_at: created
	});
	for (const [type, version] of [
		['terms', '1.0'],
		['privacy_core', '1.0'],
		['age_declaration', '1.0']
	] as const) {
		insert('consents', {
			id: id(created),
			user_id: u.id,
			type,
			version,
			action: 'given',
			method: 'checkbox',
			created_at: created
		});
	}
	for (const topic of [
		'ai',
		'web',
		'open_source',
		'india_tech',
		'design',
		'game_dev',
		'hardware'
	].slice(i % 4, (i % 4) + 3)) {
		insert('interests', { user_id: u.id, topic, weight: 1, created_at: created });
	}
	return u;
});
const U = Object.fromEntries(users.map((u) => [u.handle, u]));

// Demo admin (seed data only; real admins are granted in /admin)
const admin = {
	id: id(ago(100 * DAY)),
	handle: 'demo_admin',
	display_name: 'Demo Admin',
	created_at: ago(100 * DAY)
};
insert('users', {
	...admin,
	status: 'active',
	role: 'admin',
	age_band: '18+',
	birth_ym: '2000-01',
	onboarding_step: 6,
	terms_version: '1.0',
	privacy_version: '1.0'
});

// ── Communities (demo; John picks the real launch set) ───────────────
const communities = [
	['kerala-builders', 'Kerala Builders', 'Builders from across Kerala', 'Regional'],
	[
		'student-projects',
		'Student Projects',
		'Weekly devlogs, campus tools and open-source experiments',
		'Students'
	],
	['ai-tools', 'AI Tools', 'Building with and around models', 'AI'],
	['gamedev', 'Game Dev', 'Jams, engines and pixel art', 'Games'],
	['design', 'Design', 'Interfaces, type and illustration', 'Design']
].map(([slug, name, oneLiner, category], i) => {
	const c = {
		id: id(ago((95 - i) * DAY)),
		slug,
		name,
		one_liner: oneLiner,
		description: `${oneLiner}. Be kind, critique the work, not the person.`,
		category,
		banner: {
			colour: pick(['terracotta', 'olive', 'ochre', 'dusty-blue', 'clay']),
			motif: pick(['leaf', 'spiral', 'sun', 'wave', 'comb', 'seed-pod'])
		},
		owner_id: admin.id,
		is_official: 1,
		allow_mature: 0,
		allowed_flairs: [],
		member_count: 0,
		created_at: ago((95 - i) * DAY)
	};
	insert('communities', c);
	insert('community_mods', {
		community_id: c.id,
		user_id: admin.id,
		is_owner: 1,
		created_at: c.created_at
	});
	['No spam or link drops', 'Critique the work, not the person', 'Label Mature posts'].forEach(
		(title, p) =>
			insert('community_rules', {
				id: id(c.created_at),
				community_id: c.id,
				position: p + 1,
				title,
				text: `${title}.`,
				created_at: c.created_at
			})
	);
	return c;
});
const C = Object.fromEntries(communities.map((c) => [c.slug, c]));
const memberCounts: Record<string, number> = {};
users.forEach((u, i) => {
	for (const c of [communities[i % 5]!, communities[(i + 2) % 5]!]) {
		insert('community_members', {
			community_id: c.id,
			user_id: u.id,
			created_at: u.created_at + DAY
		});
		memberCounts[c.id] = (memberCounts[c.id] ?? 0) + 1;
	}
});
for (const [cid, n] of Object.entries(memberCounts))
	out.push(`UPDATE communities SET member_count = ${n} WHERE id = ${q(cid)};`);

// ── Posts ────────────────────────────────────────────────────────────
type PostIn = {
	author: string;
	type: 'post' | 'discussion' | 'devlog' | 'build';
	flair: string;
	title?: string;
	body: string;
	hoursAgo: number;
	community?: string;
	tags?: { ai_assisted?: boolean; feedback_mode?: string };
	build?: {
		name: string;
		one_liner: string;
		status: string;
		stack: string[];
		links: Record<string, string>;
	};
};
const postsIn: PostIn[] = [
	{
		author: 'asha_builds',
		type: 'build',
		flair: 'show_and_tell',
		hoursAgo: 2,
		community: 'kerala-builders',
		body: 'Rain warnings for every Kerala district, straight in your terminal. Pulls the IMD nowcast every 15 minutes and only pings you when your district changes colour.\n\nWorks on a 2G hotspot. Feedback on the alert wording especially welcome.',
		tags: { feedback_mode: 'feedback_welcome' },
		build: {
			name: 'Monsoon Alerts CLI',
			one_liner: 'Rain warnings for Kerala districts in your terminal.',
			status: 'launched',
			stack: ['rust', 'openweather'],
			links: { repo: 'https://github.com/asha_builds/monsoon-alerts' }
		}
	},
	{
		author: 'nikhil_p',
		type: 'discussion',
		flair: 'discussion',
		hoursAgo: 4,
		title: 'How do you get your first 10 users as a student?',
		body: 'I built a mess-menu tracker for our hostel in Trichy. Friends say it is useful, yet nobody opens it twice. Curious how other student builders got past polite feedback.'
	},
	{
		author: 'meerak',
		type: 'devlog',
		flair: 'devlog',
		hoursAgo: 6,
		community: 'student-projects',
		title: 'Week 6: rewrote the Malayalam keyboard engine',
		body: 'After five weeks of patching edge cases in the regex syllable matcher, I replaced the whole parser with a deterministic state table.\n\nKeystroke latency dropped from 18 ms to under 2 ms on budget phones, and chillu consonants now commit cleanly.',
		tags: { ai_assisted: true, feedback_mode: 'feedback_welcome' }
	},
	{
		author: 'rohan_m',
		type: 'post',
		flair: 'design',
		hoursAgo: 9,
		body: 'Designed a quiet offline study dial for late-night exam prep. No streaks, just a warm clay hourglass that resets at dawn.',
		tags: { ai_assisted: true }
	},
	{
		author: 'devika_n',
		type: 'build',
		flair: 'show_and_tell',
		hoursAgo: 20,
		community: 'kerala-builders',
		body: 'KSRTC and private bus timings for Kochi that work offline. GTFS feed cleaned up by hand, about 1,400 stops.',
		build: {
			name: 'Kochi Bus Offline',
			one_liner: 'Low-bandwidth KSRTC and private bus route lookup.',
			status: 'launched',
			stack: ['go', 'sveltekit', 'sqlite'],
			links: {
				live: 'https://example.com/kochi-bus',
				repo: 'https://github.com/devika_n/kochi-bus'
			}
		}
	},
	{
		author: 'arjun_v',
		type: 'build',
		flair: 'show_and_tell',
		hoursAgo: 30,
		body: 'A diff viewer for lab notebooks so our team can see who changed which reading, and when.',
		build: {
			name: 'Lab Notebook Diff',
			one_liner: 'See exactly what changed in a shared lab notebook.',
			status: 'wip',
			stack: ['typescript', 'sveltekit'],
			links: { repo: 'https://github.com/arjun_v/lab-diff' }
		}
	},
	{
		author: 'priya_s',
		type: 'post',
		flair: 'engineering',
		hoursAgo: 11,
		body: 'Scoped issue templates + monthly release trains took our campus CLI from burnout to boring, in the good way. Happy to share the templates.'
	},
	{
		author: 'fathima_z',
		type: 'devlog',
		flair: 'devlog',
		hoursAgo: 28,
		community: 'gamedev',
		title: 'Jam postmortem: 48 hours, one paper boat',
		body: 'We made a tiny game about steering a paper boat through Kozhikode monsoon gutters. Godot, two artists, one very tired programmer. What went right, what went wrong, and the bug that ate 6 hours.'
	},
	{
		author: 'karthik_s',
		type: 'build',
		flair: 'show_and_tell',
		hoursAgo: 52,
		body: 'LoRaWAN battery monitor for rooftop solar arrays. ESP32 + a cheap shunt; the dashboard is static and runs off a Pi.',
		build: {
			name: 'Solar Node Telemetry',
			one_liner: 'LoRaWAN battery monitor for roof arrays.',
			status: 'wip',
			stack: ['c', 'esp32', 'lorawan'],
			links: { repo: 'https://gitlab.com/karthik_s/solar-node' }
		}
	},
	{
		author: 'ananya_i',
		type: 'discussion',
		flair: 'ask',
		hoursAgo: 15,
		title: 'SvelteKit or plain HTML for a college fest site?',
		body: 'Fest is in 5 weeks, three of us, none have shipped a site before. Is SvelteKit overkill? What would you pick?'
	},
	{
		author: 'sreehari_t',
		type: 'build',
		flair: 'show_and_tell',
		hoursAgo: 70,
		community: 'ai-tools',
		body: 'An interactive tutor for Sanskrit sandhi. Type two words, see each rule fire, step by step.',
		build: {
			name: 'Sanskrit Sandhi Tutor',
			one_liner: 'Interactive compound word parser.',
			status: 'wip',
			stack: ['python', 'fastapi'],
			links: { live: 'https://example.com/sandhi' }
		}
	},
	{
		author: 'aditya_g',
		type: 'post',
		flair: 'ai_workflow',
		hoursAgo: 34,
		body: 'My eval harness for prompt changes is 60 lines of Python and a CSV. It caught three regressions this week that vibes would have missed.',
		tags: { ai_assisted: true }
	},
	{
		author: 'nikhil_p',
		type: 'build',
		flair: 'show_and_tell',
		hoursAgo: 96,
		community: 'student-projects',
		body: 'Split-bill ledger for hostel wings. UPI deep links, no sign-up for your friends.',
		build: {
			name: 'Campus Mess Ledger',
			one_liner: 'Split-bill ledger for hostel wings.',
			status: 'launched',
			stack: ['sveltekit', 'd1'],
			links: { live: 'https://example.com/mess-ledger' }
		}
	},
	{
		author: 'asha_builds',
		type: 'devlog',
		flair: 'devlog',
		hoursAgo: 140,
		title: 'Monsoon Alerts: why I dropped push for SMS-style wording',
		body: 'Short, district-first, no emoji. People read alerts on the bus, so the first five words have to carry it.'
	}
];

const posts = postsIn.map((p) => {
	const created = ago(p.hoursAgo * HOUR);
	const row = {
		id: id(created),
		author_id: U[p.author]!.id,
		type: p.type,
		title: p.title ?? p.build?.name ?? null,
		body: p.body,
		body_masked: p.body,
		body_html: toHtml(p.body),
		body_html_masked: toHtml(p.body),
		flair: p.flair,
		community_id: p.community ? C[p.community]!.id : null,
		also_main: 1,
		is_mature: 0,
		ai_assisted: p.tags?.ai_assisted ? 1 : 0,
		feedback_mode: p.tags?.feedback_mode ?? null,
		status: 'live',
		score: 0,
		hot_score: 0,
		last_activity_at: created,
		comment_count: 0,
		created_at: created
	};
	insert('posts', row);
	if (p.build) {
		insert('builds', {
			post_id: row.id,
			name: p.build.name,
			one_liner: p.build.one_liner,
			build_status: p.build.status,
			links: p.build.links,
			stack: p.build.stack,
			created_at: created
		});
	}
	return { ...row, isBuild: !!p.build };
});
for (const u of users) {
	const n = posts.filter((p) => p.author_id === u.id).length;
	if (n) out.push(`UPDATE users SET post_count = ${n} WHERE id = ${q(u.id)};`);
}

// ── Comments, votes, follows ─────────────────────────────────────────
const lines = [
	'2 ms per keystroke on older Android is huge. Flat array or loaded at startup?',
	'This is exactly what our hostel needed last semester.',
	'Would love to see the test suite in the repo, especially the edge cases.',
	'The alert wording is great. Maybe put the district name first?',
	'We tried release trains too; the trick was a fixed date, not a fixed scope.',
	'Plain HTML. Ship it in a week, then decide.',
	'How are you handling stops with two names in Malayalam and English?',
	'That bug sounds painful. Godot signals?'
];
for (const p of posts) {
	const n = 1 + Math.floor(rand() * 4);
	let last = p.created_at;
	for (let k = 0; k < n; k++) {
		const author = pick(users);
		const created = Math.min(NOW - 60_000, p.created_at + (k + 1) * 37 * 60_000);
		const body = pick(lines);
		insert('comments', {
			id: id(created),
			post_id: p.id,
			author_id: author.id,
			body,
			body_masked: body,
			body_html: toHtml(body),
			body_html_masked: toHtml(body),
			depth: 0,
			status: 'live',
			score: Math.floor(rand() * 15),
			created_at: created
		});
		last = Math.max(last, created);
	}
	out.push(
		`UPDATE posts SET comment_count = ${n}, last_activity_at = ${last} WHERE id = ${q(p.id)};`
	);

	const voters = users.filter((u) => u.id !== p.author_id && rand() < 0.6);
	let score = 0;
	for (const v of voters) {
		const weight = 1 + Math.log10(v.karma + 1);
		score += weight;
		insert('votes', {
			user_id: v.id,
			target_type: 'post',
			target_id: p.id,
			target_author_id: p.author_id,
			value: 1,
			weight: Number(weight.toFixed(3)),
			created_at: p.created_at + HOUR
		});
	}
	const hot = (score - 1) / Math.pow((NOW - p.created_at) / HOUR + 2, 1.5);
	out.push(
		`UPDATE posts SET score = ${score.toFixed(3)}, hot_score = ${hot.toFixed(6)} WHERE id = ${q(p.id)};`
	);
}
users.forEach((u, i) => {
	for (const other of users.slice(i + 1, i + 6))
		insert('follows', {
			follower_id: u.id,
			followee_type: 'user',
			followee_id: other.id,
			created_at: u.created_at + 2 * DAY
		});
});

// ── Feedback on builds ───────────────────────────────────────────────
const works =
	'Clear one-liner and it worked on my phone first try. The install steps were short and honest.';
const change =
	'I would add a screenshot of the main screen to the post and explain the offline mode in one line.';
for (const b of posts.filter((p) => p.isBuild)) {
	const reviewers = users.filter((u) => u.id !== b.author_id).slice(0, 2 + Math.floor(rand() * 3));
	for (const r of reviewers) {
		const full = rand() < 0.6;
		insert('feedback', {
			id: id(b.created_at + HOUR),
			build_id: b.id,
			reviewer_id: r.id,
			idea: 3 + Math.floor(rand() * 3),
			design: 2 + Math.floor(rand() * 4),
			execution: 3 + Math.floor(rand() * 3),
			usefulness: 3 + Math.floor(rand() * 3),
			would_use: pick(['yes', 'yes', 'maybe', 'no']),
			works: full ? works : null,
			change: full ? change : null,
			is_full: full ? 1 : 0,
			helpful_at: full && rand() < 0.5 ? b.created_at + 3 * HOUR : null,
			created_at: b.created_at + HOUR
		});
	}
	out.push(`UPDATE builds SET feedback_count = ${reviewers.length} WHERE post_id = ${q(b.id)};`);
}

// ── Career entries ───────────────────────────────────────────────────
const career = [
	[
		'asha_builds',
		'education',
		'B.Tech, Computer Science',
		'CET Thiruvananthapuram',
		'2022-08',
		null,
		true,
		{ degree: 'B.Tech', field: 'Computer Science', grade: 'CGPA 8.4' }
	],
	[
		'asha_builds',
		'experience',
		'Frontend intern',
		'Zoho',
		'2026-05',
		'2026-07',
		false,
		{ employment_type: 'internship', location_type: 'hybrid' }
	],
	['asha_builds', 'award', "Winner, HACK'TVM 2026", 'IEEE SB CET', '2026-03', null, false, {}],
	['asha_builds', 'language', 'Malayalam', null, null, null, false, { proficiency: 'native' }],
	[
		'asha_builds',
		'language',
		'English',
		null,
		null,
		null,
		false,
		{ proficiency: 'full_professional' }
	],
	['asha_builds', 'skill', 'Rust', null, null, null, false, { level: 'comfortable' }],
	[
		'meerak',
		'education',
		'B.Sc, Linguistics',
		'Maharaja’s College, Ernakulam',
		'2023-06',
		null,
		true,
		{ degree: 'B.Sc', field: 'Linguistics' }
	],
	[
		'meerak',
		'volunteering',
		'Typography volunteer',
		'Swathanthra Malayalam Computing',
		'2024-01',
		null,
		true,
		{ cause: 'tech_for_good' }
	],
	[
		'devika_n',
		'experience',
		'Open data fellow',
		'Kochi Metro Rail',
		'2025-12',
		null,
		true,
		{ employment_type: 'apprenticeship', location_type: 'on_site' }
	],
	[
		'priya_s',
		'certification',
		'AWS Cloud Practitioner',
		'Amazon Web Services',
		'2025-09',
		null,
		false,
		{ credential_id: 'DEMO-1234' }
	],
	[
		'karthik_s',
		'education',
		'Diploma, Electrical Engineering',
		'PSG Polytechnic College',
		'2021-06',
		'2024-05',
		false,
		{ degree: 'Diploma' }
	]
] as const;
career.forEach(([handle, kind, title, org, start, end, current, details], i) => {
	insert('career_entries', {
		id: id(ago(30 * DAY)),
		user_id: U[handle]!.id,
		kind,
		title,
		organisation: org,
		details,
		start_month: start,
		end_month: end,
		is_current: current ? 1 : 0,
		visibility: 'public',
		show_in_header: current && kind === 'education' ? 1 : 0,
		source: 'manual',
		sort_order: i,
		created_at: ago(30 * DAY)
	});
});

// ── Marks ────────────────────────────────────────────────────────────
for (const u of users.slice(0, 8))
	insert('marks', { user_id: u.id, mark: 'early_member', earned_at: u.created_at });
for (const b of posts.filter((p) => p.isBuild)) {
	out.push(
		`INSERT OR IGNORE INTO marks (user_id, mark, earned_at) VALUES (${q(b.author_id)}, 'first_ship', ${b.created_at});`
	);
}

// ── News ─────────────────────────────────────────────────────────────
const sources = [
	[
		'PIB press releases',
		'https://pib.gov.in/RssMain.aspx',
		'A',
		'PIB copyright policy: free reproduction if accurate',
		'india_tech'
	],
	[
		'CISA advisories',
		'https://www.cisa.gov/cybersecurity-advisories/all.xml',
		'A',
		'US federal work, public domain',
		'security'
	],
	[
		'GitHub Blog',
		'https://github.blog/feed/',
		'B',
		'Headline, feed excerpt and link only',
		'open_source'
	],
	[
		'Cloudflare Blog',
		'https://blog.cloudflare.com/rss/',
		'B',
		'Headline, feed excerpt and link only',
		'web'
	]
].map(
	([name, url, tier, licence, topic]): {
		id: string;
		name: string;
		url: string;
		tier: string;
		licence: string;
		topic: string;
		enabled: number;
		created_at: number;
	} => {
		const s = {
			id: id(ago(60 * DAY)),
			name: name!,
			url: url!,
			tier: tier!,
			licence: licence!,
			topic: topic!,
			enabled: 1,
			created_at: ago(60 * DAY)
		};
		insert('news_sources', s);
		return s;
	}
);
const news = [
	[0, 'Scheme announced for student innovation labs in polytechnics', ['india_tech']],
	[1, 'Advisory: patch widely used VPN appliances', ['security']],
	[2, 'How small student teams maintain open-source CLIs without burning out', ['open_source']],
	[3, 'Faster D1 queries with covering indexes', ['web']]
] as const;
news.forEach(([si, title, topics], i) => {
	const s = sources[si]!;
	const created = ago((3 + i * 5) * HOUR);
	insert('news_items', {
		id: id(created),
		source_id: s.id,
		url: `${s.url.replace(/\/[^/]*$/, '')}/demo-${i}`,
		url_hash: `demo-${i}`,
		title,
		excerpt: 'Demo excerpt from the feed. In production this comes from the source feed itself.',
		ai_brief: s.tier === 'B' ? 'Demo AI summary written from the feed text only.' : null,
		body: s.tier === 'A' ? 'Demo full text for a Tier A source.' : null,
		topics,
		published_at: created,
		created_at: created
	});
});

process.stdout.write(out.join('\n') + '\n');
