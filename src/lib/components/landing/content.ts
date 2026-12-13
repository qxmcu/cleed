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
		body: 'Official communities with their own rules, pinned posts and moderators, plus discussions where the best answer rises to the top.',
		points: [
			'Rules are shown before you post, not after you break them',
			'Ask a question and mark the top answer',
			'Every community keeps its own public modlog'
		]
	},
	{
		scene: 'news',
		kicker: 'News',
		title: 'Tech news, picked for builders.',
		body: 'Stories from India and the world, sorted into AI, Security, Web and Open source. Summaries written by AI are always labelled as AI.',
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
			'Replies, reactions, and read receipts you can turn off',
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
			'Quiet hours from 10 PM to 8 AM, India time',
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

/** The spec's three glass-box points come first, then the rest of the safety story. */
export const SAFETY: SafetyItem[] = [
	{
		title: 'AI labels with reasons',
		text: 'When the AI flags something it names the rule and says why, in plain words.',
		tone: 'terracotta'
	},
	{
		title: 'Humans decide',
		text: 'AI never bans, mutes or hides anyone. A person reviews and makes the call.',
		tone: 'ochre'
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
	{ title: 'Collaborators', text: 'Credit everyone who built it with you.' }
];

export const PROMISES = [
	'Never sell your data',
	'Never train AI on your work',
	'Export anytime',
	'Open source',
	'No ads, no trackers'
];
