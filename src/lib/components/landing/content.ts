// Everything Cleed does, one line each, for the /features page. The landing page keeps to a few
// sections; the full list lives here, grouped and without repeats (tests/unit/features.test.ts
// checks that no title or line appears twice).

export type Feature = { title: string; text: string };
export type FeatureGroup = { id: string; title: string; features: Feature[] };

export const FEATURE_GROUPS: FeatureGroup[] = [
	{
		id: 'build',
		title: 'Build and share',
		features: [
			{ title: 'Builds', text: 'Post what you made with its links, stack and status.' },
			{
				title: 'Structured feedback',
				text: 'Reviews rate Idea, Design, Execution and Usefulness, and answer “Would you use it?”'
			},
			{ title: 'Private feedback', text: 'Keep reviews to yourself until you are ready.' },
			{ title: 'Devlogs', text: 'Post progress as you go, on one timeline people can follow.' },
			{
				title: 'Project hubs',
				text: 'Every build and devlog of a project in one place, shared with collaborators.'
			},
			{ title: 'Repo import', text: 'Bring in public repos from GitHub or GitLab in a click.' },
			{ title: 'Collaborators', text: 'Credit everyone who built it with you.' },
			{
				title: 'Discover',
				text: 'List a build with a logo and tagline, with boards for today, this week, this month, all time and new.'
			},
			{
				title: 'Fair voting',
				text: 'Nobody votes on their own build, and new accounts wait a week to vote.'
			},
			{
				title: 'Ship Friday',
				text: 'The weekly launch board. The top three stay on the record and on your profile.'
			},
			{ title: 'Photos and GIFs', text: 'Add images to posts and comments.' }
		]
	},
	{
		id: 'people',
		title: 'People and careers',
		features: [
			{
				title: 'Portfolio',
				text: 'Featured builds, a shipping record and your stack on one page, also as a PDF.'
			},
			{
				title: 'Career profile',
				text: 'Experience, education, certifications, volunteering and skills.'
			},
			{
				title: 'LinkedIn import',
				text: 'Read from your own data file in your browser, never scraped.'
			},
			{
				title: 'Entry visibility',
				text: 'Each entry can be public, members only or just for you.'
			},
			{ title: 'Marks', text: 'Stamps for shipping, streaks and helpful feedback.' },
			{
				title: 'Craft rank and karma',
				text: 'Rank grows with builds shipped and reviews marked helpful.'
			},
			{ title: 'Follow', text: 'Follow builders and hear about their new devlogs.' },
			{
				title: 'Search',
				text: 'Posts, builds, people, communities and news in one box.'
			},
			{ title: 'Bookmarks', text: 'Save posts and builds into folders for later.' },
			{ title: 'Data export', text: 'Download everything you have shared, any time.' }
		]
	},
	{
		id: 'talk',
		title: 'Talk',
		features: [
			{
				title: 'Communities',
				text: 'Each with its own rules, flairs, pinned posts and moderators.'
			},
			{
				title: 'Rules first',
				text: 'Joining means accepting the rules, and you can pick a flair of your own.'
			},
			{
				title: 'Private communities',
				text: 'Invite-only spaces for a team, club or class, hidden from search.'
			},
			{ title: 'Discussions', text: 'Ask a question and mark the answer that helped.' },
			{
				title: 'Reposts and quotes',
				text: 'Pass a post on, or quote it with your own take.'
			},
			{
				title: 'Messages',
				text: 'A first message arrives as a request to accept, decline, block or report.'
			},
			{
				title: 'Chat extras',
				text: 'Replies, reactions, photos, GIFs and read receipts you can turn off.'
			},
			{
				title: 'Group chats',
				text: 'Up to 250 people, private or open to a whole community, with mods and invites.'
			},
			{
				title: 'Tidy chats',
				text: 'Messages are encrypted at rest, chat photos expire after 30 days and old history is packed away.'
			}
		]
	},
	{
		id: 'loop',
		title: 'Stay in the loop',
		features: [
			{
				title: 'News',
				text: 'Stories from around the world, matched to the topics you pick from 44 interests.'
			},
			{
				title: 'Credited sources',
				text: 'Read in Cleed or at the source, and start a discussion on any story.'
			},
			{
				title: 'Labelled summaries',
				text: 'News summaries written by AI are always labelled as AI.'
			},
			{ title: 'Why this story', text: 'See why a story is shown and ask for less like it.' },
			{
				title: 'Sorts',
				text: 'Sort any feed or community by Hot, Active, New, Top or Controversial.'
			},
			{ title: 'RSS', text: 'Feeds for every community, every profile and the news page.' },
			{
				title: 'Notifications',
				text: 'The bell, push on your phone, a Telegram bot or a Discord webhook.'
			},
			{
				title: 'Quiet hours',
				text: 'Nothing buzzes from 10 PM to 8 AM IST (UTC+5:30), and pushes come bundled.'
			},
			{ title: 'Email', text: 'Only for your account, security and legal notices.' },
			{ title: 'Support Cleed', text: 'Star the repo, share it, or chip in by UPI.' }
		]
	},
	{
		id: 'safety',
		title: 'Safety and control',
		features: [
			{
				title: 'People decide',
				text: 'A person reviews every ban, mute or removal and makes the call.'
			},
			{
				title: 'Reasons you can read',
				text: 'Every flag names the rule it is about and says why, in plain words.'
			},
			{
				title: 'Public modlog',
				text: 'Every moderation action is logged for anyone to read, without personal details.'
			},
			{
				title: 'Appeals',
				text: 'Any decision can be appealed, and a person reviews it within 7 days.'
			},
			{
				title: 'Report',
				text: 'On every post, comment, profile and message. Reports from teens go first.'
			},
			{
				title: 'Block and mute',
				text: 'Block a person or a whole community, or mute words and authors, just for you.'
			},
			{ title: 'Filters', text: 'Mask swear words and hide Mature posts.' },
			{
				title: 'Spam checks',
				text: 'New accounts, first messages and fast posting get extra checks.'
			},
			{
				title: 'AI slop marks',
				text: 'A label shows only after many marks, never hides a post, and reads kindly for under-18s.'
			},
			{
				title: 'Teen accounts',
				text: 'Ages 14 to 17 join with a parent’s consent. Mature stays hidden and profiles stay out of search engines.'
			},
			{
				title: 'Trusted colleagues',
				text: 'Teens choose who can message them, and an adult needs a parent’s approval first.'
			},
			{
				title: 'Teen-safe groups',
				text: 'Group chats never mix under-18s and adults, and teens only see G-rated GIFs.'
			},
			{
				title: 'Your data',
				text: 'Never sold, never used to train AI, with no ads and no trackers.'
			},
			{ title: 'Dark and Paper', text: 'Two calm themes, or follow your device.' },
			{
				title: 'Made for every screen',
				text: 'Works on a 360 px phone and a slow network, and with a keyboard alone.'
			}
		]
	}
];
