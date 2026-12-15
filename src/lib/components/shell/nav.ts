// Shell navigation (spec: Layout and navigation).
import { House, Newspaper, Users, Rocket, Bookmark, Trophy } from '@lucide/svelte';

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
	{
		href: '/ship-friday',
		label: 'Ship Friday',
		icon: Rocket,
		match: (p: string) => p.startsWith('/ship-friday')
	},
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
] as const;

export const NEW_ITEMS = [
	{ id: 'post', label: 'Post', href: '/new?type=post' },
	{ id: 'discussion', label: 'Discussion', href: '/new?type=discussion' },
	{ id: 'build', label: 'Build', href: '/new?type=build' },
	{ id: 'devlog', label: 'Devlog', href: '/new?type=devlog' }
] as const;

export const FOOTER_LINKS = [
	{ href: '/about', label: 'About' },
	{ href: '/features', label: 'Features' },
	{ href: '/promises', label: 'Promises' },
	{ href: '/modlog', label: 'Modlog' },
	{ href: '/status', label: 'Status' },
	{ href: '/changelog', label: 'Changelog' },
	{ href: '/support', label: 'Support' },
	{ href: '/legal/terms', label: 'Terms' },
	{ href: '/legal/privacy', label: 'Privacy' },
	{ href: '/legal/guidelines', label: 'Guidelines' },
	{ href: '/legal/grievance', label: 'Grievance' },
	{ href: 'https://github.com/qxmcu/cleed', label: 'GitHub' }
] as const;

export const RAIL_LINKS = [
	{ href: '/about', label: 'About' },
	{ href: '/promises', label: 'Promises' },
	{ href: '/status', label: 'Status' },
	{ href: '/legal', label: 'Legal' },
	{ href: '/legal/grievance', label: 'Grievance' },
	{ href: 'https://github.com/qxmcu/cleed', label: 'GitHub repo' }
] as const;

/** Sign-in link that brings the visitor back (relative paths only). */
export function signInHref(path: string): string {
	return path && path.startsWith('/') && !path.startsWith('//') && path !== '/signin'
		? `/signin?next=${encodeURIComponent(path)}`
		: '/signin';
}
