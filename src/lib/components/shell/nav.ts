// Shell navigation (spec: Layout and navigation).
import { House, Newspaper, Users, Rocket, Bookmark, Trophy } from '@lucide/svelte';
import { SHOW_SHIP_FRIDAY } from '#lib/shared/features.ts';

export { SHOW_SHIP_FRIDAY };

export const MAIN_NAV = [
	{
		href: '/',
		label: 'Home',
		icon: House,
		match: (p: string) => ['/', '/latest', '/top', '/following', '/discussions'].includes(p)
	},
	{ href: '/news', label: 'News', icon: Newspaper, match: (p: string) => p.startsWith('/news') },
	{
		href: '/c',
		label: 'Communities',
		icon: Users,
		match: (p: string) => p === '/c' || p.startsWith('/c/')
	},
	...(SHOW_SHIP_FRIDAY
		? [
				{
					href: '/ship-friday',
					label: 'Ship Friday',
					icon: Rocket,
					match: (p: string) => p.startsWith('/ship-friday')
				}
			]
		: []),
	{
		href: '/discover',
		label: 'Discover builds',
		icon: Trophy,
		match: (p: string) => p.startsWith('/discover')
	},
	{
		href: '/bookmarks',
		label: 'Bookmarks',
		icon: Bookmark,
		match: (p: string) => p.startsWith('/bookmarks'),
		member: true
	}
];

export const NEW_ITEMS = [
	{ id: 'post', label: 'Post', href: '/new?type=post' },
	{ id: 'discussion', label: 'Discussion', href: '/new?type=discussion' },
	{ id: 'build', label: 'Build', href: '/new?type=build' },
	{ id: 'devlog', label: 'Devlog', href: '/new?type=devlog' }
] as const;

/** Footer columns (signed-out pages and phones). */
export const FOOTER_COLUMNS = [
	{
		title: 'Cleed',
		links: [
			{ href: '/about', label: 'About' },
			{ href: '/changelog', label: 'Changelog' },
			{ href: '/news', label: 'News' },
			{ href: 'https://buymeatea.in/qxmcu', label: 'Buy me a tea' }
		]
	},
	{
		title: 'Legal',
		links: [
			{ href: '/legal/terms', label: 'Terms of Service' },
			{ href: '/legal/privacy', label: 'Privacy Notice' },
			{ href: '/legal/guidelines', label: 'Community Guidelines' },
			{ href: '/legal/cookies', label: 'Cookie Notice' },
			{ href: '/legal/grievance', label: 'Grievance Officer' },
			{ href: '/legal', label: 'All legal pages' }
		]
	}
] as const;

/** Small links under the right rail. */
export const RAIL_LINKS = [
	{ href: '/about', label: 'About' },
	{ href: '/changelog', label: 'Changelog' },
	{ href: '/legal/terms', label: 'Terms' },
	{ href: '/legal/privacy', label: 'Privacy' },
	{ href: '/legal/guidelines', label: 'Guidelines' },
	{ href: '/legal/grievance', label: 'Grievance' },
	{ href: '/legal', label: 'Legal' }
] as const;

/** Sign-in link that brings the visitor back (relative paths only). */
export function signInHref(path: string): string {
	return path && path.startsWith('/') && !path.startsWith('//') && path !== '/signin'
		? `/signin?next=${encodeURIComponent(path)}`
		: '/signin';
}
