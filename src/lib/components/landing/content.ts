// Copy for the landing page's feature story, safety section and small-things grid.
// Kept apart from the markup so the page reads as structure and the words are easy to review.
import type { SceneName } from './FeatureScene.svelte';

export type Chapter = {
	scene: SceneName;
	kicker: string;
	title: string;
	body: string;
	points: string[];
};

export const CHAPTERS: Chapter[] = [
	{
		scene: 'portfolio',
		kicker: 'Portfolio',
		title: 'A portfolio that shows what you shipped.',
		body: 'Featured builds, a shipping record, your stack and the Marks you earn, on one page you can share or save as a PDF.',
		points: [
			'A career profile: experience, education, certifications, volunteering and skills',
			'Bring in your LinkedIn data file. It is read in your browser, never scraped',
			'Each entry can be public, members only or just for you'
		]
	},
	{
		scene: 'feedback',
		kicker: 'Feedback',
		title: 'Feedback that actually helps.',
		body: 'Every build gets structured reviews: Idea, Design, Execution and Usefulness, plus a straight answer to “Would you use it?”',
		points: [
			'Full reviews say what works and what the reviewer would change',
			'Builders mark reviews helpful, and helpful reviewers earn karma',
			'Not ready for an audience? Keep your feedback private'
		]
	},
	{
		scene: 'devlogs',
		kicker: 'Devlogs',
		title: 'Build in public, one devlog at a time.',
		body: 'Post progress as you go. Every devlog and build in a project lands on one timeline that people can follow.',
		points: [
			'Import your public repos from GitHub or GitLab in a click',
			'Followers hear about each new devlog',
			'Collaborators share the project hub with you'
		]
	},
	{
		scene: 'discover',
		kicker: 'Discover',
		title: 'A launch pad for every build.',
		body: 'List your build with a logo, a tagline and its links, and let builders upvote what they would actually use.',
		points: [
			'Leaderboards for today, this week, this month and all time',
			'A New board, so fresh builds get seen too',
			'Fair by design: no voting on your own build, and new accounts wait a week to vote'
		]
	},
	{
		scene: 'ship-friday',
		kicker: 'Ship Friday',
		title: 'Launch on Friday, with everyone.',
		body: 'Ship Friday is the weekly launch board. The best builds of the week rise to the top three and stay on the record.',
		points: [
			'Marks are stamps for shipping, streaks and helpful feedback',
			'Your launches show up on your profile, month by month',
			'This week’s top three show on the front page'
		]
	},
	{
		scene: 'communities',
		kicker: 'Communities',
		title: 'Communities for what you build.',
		body: 'Communities with their own rules, flairs, pinned posts and moderators, plus discussions where the best answer rises to the top.',
		points: [
			'Every post wears one of the community’s own flairs, and members can pick a flair of their own',
			'Joining means ticking to accept the rules, so everyone starts on the same page',
			'Private, invite-only communities for your team, club or class',
			'Ask a question, mark the top answer, and add a photo or GIF to a comment'
		]
	},
	{
		scene: 'feeds',
		kicker: 'Your feed',
		title: 'Your feed, sorted your way.',
		body: 'Sort any community by Hot, Active, New, Top or Controversial, and take Cleed anywhere with RSS.',
		points: [
			'RSS feeds for every community, every profile and the news page',
			'Block a person or a whole community, just for you',
			'Mute words and authors without them being told'
		]
	},
	{
		scene: 'groups',
		kicker: 'Group chats',
		title: 'Group chats for your crew.',
		body: 'Start a private group with friends, or open a chat for a whole community that any member can join.',
		points: [
			'Up to 250 people, with names, mods and invitations',
			'Owners pick the mods, and mods invite and remove people',
			'Groups never mix under-18s and adults'
		]
	},
	{
		scene: 'reposts',
		kicker: 'Reposts',
		title: 'Pass it on, or add your take.',
		body: 'Repost a post, build or news story to your followers, or quote it with your own words to start a conversation.',
		points: [
			'Quotes show the original right inside your post',
			'Authors hear when someone quotes them',
			'Followers see “reposted by” in their Following feed'
		]
	},
	{
		scene: 'news',
		kicker: 'News',
		title: 'Tech news, tuned to your interests.',
		body: 'Stories from around the world, matched to the topics you pick from 44 interests, from AI and Web to Space and Climate tech. Summaries written by AI are always labelled as AI.',
		points: [
			'Read in Cleed or at the source, always credited',
			'Start a discussion on any story',
			'See why a story is shown to you, and ask for less like it'
		]
	},
	{
		scene: 'messages',
		kicker: 'Messages',
		title: 'Private messages, safe by default.',
		body: 'Message other builders directly. A first message arrives as a request the other person can accept, decline, block or report.',
		points: [
			'Replies, reactions, photos and GIFs, and read receipts you can turn off',
			'Messages are encrypted at rest on Cleed’s servers',
			'Under-18s talk only to teens they follow back, or to Trusted colleagues a parent approves'
		]
	},
	{
		scene: 'notifications',
		kicker: 'Notifications',
		title: 'Hear about it your way.',
		body: 'The bell on the site, push on your phone, a Telegram bot or a Discord webhook. Pick what reaches you and where.',
		points: [
			'Quiet hours from 10 PM to 8 AM IST (UTC+5:30)',
			'Bundled pushes, not a buzz for every upvote',
			'Email only for your account, security and legal notices'
		]
	}
];

export type SafetyItem = {
	title: string;
	text: string;
	tone: 'terracotta' | 'ochre' | 'olive' | 'blue' | 'clay';
};

/** The spec's three open-moderation points come first, then the rest of the safety story. */
export const SAFETY: SafetyItem[] = [
	{
		title: 'People decide',
		text: 'A person reviews every ban, mute or removal and makes the call. Automated checks never do.',
		tone: 'ochre'
	},
	{
		title: 'Reasons you can read',
		text: 'Every flag names the rule it is about and says why, in plain words.',
		tone: 'terracotta'
	},
	{
		title: 'Public modlog',
		text: 'Every moderation action is logged where anyone can read it, without personal details.',
		tone: 'olive'
	},
	{
		title: 'Appeals',
		text: 'Every decision can be appealed, and a human reviews it within 7 days.',
		tone: 'blue'
	},
	{
		title: 'Teen accounts',
		text: 'Ages 14 to 17 join with a parent’s or guardian’s consent. Mature posts stay hidden, swear masking stays on and profiles stay out of search engines.',
		tone: 'clay'
	},
	{
		title: 'Trusted colleagues',
		text: 'Teens choose who can message them. An adult needs the parent’s approval first, and parents can remove anyone.',
		tone: 'terracotta'
	},
	{
		title: 'AI slop marks',
		text: 'Members can mark low-effort AI posts. The label appears only after many marks and never hides or ranks anything down. For under-18s it reads kindly: “Used AI, needs improvement”.',
		tone: 'clay'
	},
	{
		title: 'Teen-safe group chats',
		text: 'Group chats never mix under-18s and adults, and chats with teens use only Cleed’s own GIF set.',
		tone: 'terracotta'
	},
	{
		title: 'Chats that tidy themselves',
		text: 'Chat photos expire after 30 days and never appear on public pages. Older history is packed away, encrypted.',
		tone: 'ochre'
	},
	{
		title: 'Block people and communities',
		text: 'Blocking a person or a whole community takes them out of your feeds, search and messages. Only you are affected.',
		tone: 'clay'
	},
	{
		title: 'Report and block',
		text: 'On every post, comment, profile and message. Reports from teens go to the front of the queue.',
		tone: 'ochre'
	},
	{
		title: 'Your feed, your filters',
		text: 'Mask swear words, hide Mature posts and mute anyone, without them being told.',
		tone: 'olive'
	},
	{
		title: 'Spam and bot checks',
		text: 'New accounts, first messages and fast posting get extra checks, so real builders stay visible.',
		tone: 'blue'
	}
];

export const SMALL_THINGS = [
	{ title: 'Search everything', text: 'Posts, builds, people, communities and news in one box.' },
	{ title: 'Dark and Paper', text: 'Two calm themes, or follow your device.' },
	{ title: 'Made for phones', text: 'Works on a 360 px screen and a slow network.' },
	{ title: 'Keyboard friendly', text: 'Every control has a label and a visible focus.' },
	{ title: 'Bookmarks', text: 'Save posts and builds into folders for later.' },
	{ title: 'Collaborators', text: 'Credit everyone who built it with you.' },
	{ title: 'RSS everywhere', text: 'Follow any community, profile or the news in your reader.' },
	{ title: 'Support Cleed', text: 'Star the repo, share it, or chip in by UPI.' }
];

export const PROMISES = [
	'Never sell your data',
	'Never train AI on your work',
	'Export anytime',
	'Open source',
	'No ads, no trackers'
];
