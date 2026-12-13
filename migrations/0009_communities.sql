-- Phase 7: official communities (blueprint › Cleed Communities; build-spec › Screens ›
-- communities, community mod tools; Key user flow 9). Additive only.

-- Allowed post types per community (empty = all), next to allowed_flairs.
ALTER TABLE communities ADD COLUMN allowed_types TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_types));

CREATE INDEX communities_created ON communities (archived, created_at);
CREATE INDEX communities_owner ON communities (owner_id);
CREATE INDEX posts_community_hot ON posts (community_id, hot_score) WHERE status = 'live';
CREATE INDEX posts_community_score ON posts (community_id, score) WHERE status = 'live';
CREATE INDEX posts_community_pinned ON posts (community_id, community_pinned) WHERE community_pinned = 1;

-- The launch set (chosen by the project owner, 13 Dec 2026): ten broad official communities run
-- by Cleed's admins (no owner). Members create the rest once COMMUNITY_CREATE_OPEN is on.
INSERT OR IGNORE INTO communities (id, slug, name, one_liner, description, category, banner, is_official, created_at) VALUES
	('01M9PB6000WXWCBYB6WK952SWA', 'technology', 'Technology', 'Tech news, gadgets, hardware and discussions.',
	 'News, gadgets, hardware and the big tech conversations. Share a link with your own take, or start a discussion.',
	 'technology', '{"color":"dusty-blue","motif":"sun"}', 1, 1797120000000),
	('01M9PB600010DD3YRST4CHN5KN', 'programming', 'Programming', 'Coding, languages, web and app development.',
	 'Languages, frameworks, web and app development, tooling and the craft of writing code. Share what you built or learned.',
	 'programming', '{"color":"olive","motif":"comb"}', 1, 1797120000000),
	('01M9PB6000Y8RB9KEFCACRY5T3', 'ai', 'AI', 'AI, ML, LLMs and automation.',
	 'Machine learning, LLMs, agents and automation. Show how you build with AI, with what worked and what did not.',
	 'ai', '{"color":"terracotta","motif":"spiral"}', 1, 1797120000000),
	('01M9PB6000M844WQ28NP5Y4T1Z', 'cybersecurity', 'Cybersecurity', 'Hacking, security and privacy.',
	 'Security research, CTFs, privacy and defending systems. Learn and share responsibly.',
	 'security', '{"color":"clay","motif":"wave"}', 1, 1797120000000),
	('01M9PB60008ZP24HA7WYHDTRZM', 'opensource', 'Open Source', 'Open source, Linux and self-hosting.',
	 'Open-source projects, Linux, self-hosting and contributing. Find a project, ask for contributors or share your setup.',
	 'opensource', '{"color":"olive","motif":"leaf"}', 1, 1797120000000),
	('01M9PB6000BEHPASE5TR8WXC0R', 'builders', 'Builders', 'Side projects, startups, indie hacking and showcases.',
	 'Side projects, startups and indie hacking. Show what you shipped, share numbers and lessons, and ask for feedback.',
	 'projects', '{"color":"terracotta","motif":"seed"}', 1, 1797120000000),
	('01M9PB6000T70R12S7Z5A4XTSH', 'design', 'Design', 'UI/UX, product design and creative technology.',
	 'Interfaces, product design, illustration and creative coding. Ask for critique and share your process.',
	 'design', '{"color":"ochre","motif":"wave"}', 1, 1797120000000),
	('01M9PB6000RTADDD8EPBMMCDC6', 'asktech', 'AskTech', 'Questions, learning, troubleshooting and help.',
	 'Stuck on something? Ask here. Learning questions, troubleshooting and how-do-I are all welcome, at any level.',
	 'help', '{"color":"dusty-blue","motif":"comb"}', 1, 1797120000000),
	('01M9PB600002CBTXQQSCA60M5S', 'careers', 'Careers', 'Jobs, internships and career advice.',
	 'Jobs, internships, resumes, interviews and career advice for students and early builders.',
	 'careers', '{"color":"ochre","motif":"sun"}', 1, 1797120000000),
	('01M9PB6000GGHNT6W42RARYAZ3', 'memes', 'Memes', 'Tech humor and developer culture.',
	 'Tech humour, developer culture and the funny side of building. Keep it kind.',
	 'fun', '{"color":"clay","motif":"spiral"}', 1, 1797120000000);

INSERT OR IGNORE INTO community_rules (id, community_id, position, title, text) VALUES
	('01M9PB60000432CF1XMWCEJZ05', '01M9PB6000WXWCBYB6WK952SWA', 1, 'Add your own take', 'Links need a line or two on why they matter. Bare links are removed.'),
	('01M9PB6000XHT5GMEJ146S6JR4', '01M9PB6000WXWCBYB6WK952SWA', 2, 'No clickbait', 'Use the real headline or a plain description of the link.'),
	('01M9PB60000T78F603XZBCWC8T', '01M9PB600010DD3YRST4CHN5KN', 1, 'Give context when asking', 'Include what you tried, the error and your stack so people can help.'),
	('01M9PB6000R7STD0HK1DBS629D', '01M9PB600010DD3YRST4CHN5KN', 2, 'No language wars', 'Compare tools with reasons. Mocking people for their stack is removed.'),
	('01M9PB6000WG0NJR445DF0QQX8', '01M9PB600010DD3YRST4CHN5KN', 3, 'Format your code', 'Use code blocks, and share the smallest example that shows the problem.'),
	('01M9PB6000662GFSGTZJB48EY4', '01M9PB6000Y8RB9KEFCACRY5T3', 1, 'Show, do not hype', 'Share results and how you got them. Bare tool lists and hype posts are removed.'),
	('01M9PB6000HDD14HTWF32BJQ85', '01M9PB6000Y8RB9KEFCACRY5T3', 2, 'Label AI output', 'Mark posts and images that are AI-generated or AI-assisted.'),
	('01M9PB6000Q8WN821YPK214Y4K', '01M9PB6000Y8RB9KEFCACRY5T3', 3, 'No selling prompts or courses', 'Paid prompt packs, courses and referral links are removed.'),
	('01M9PB60000RR04557GTNRXWX5', '01M9PB6000M844WQ28NP5Y4T1Z', 1, 'Legal and ethical only', 'No help attacking systems you do not own or have permission to test.'),
	('01M9PB60001K5Y1E7ZZG0QK9CA', '01M9PB6000M844WQ28NP5Y4T1Z', 2, 'No leaked data', 'Never post credentials, personal data or dumps, even redacted.'),
	('01M9PB6000NWZFMSGCVCDREMD8', '01M9PB6000M844WQ28NP5Y4T1Z', 3, 'Disclose responsibly', 'Report unpatched vulnerabilities to the vendor before posting details.'),
	('01M9PB6000WM42H2HPK18SXC1H', '01M9PB60008ZP24HA7WYHDTRZM', 1, 'Share the repo', 'Project posts link the source and say what licence it uses.'),
	('01M9PB6000F937W6Q4CCYGB0Y2', '01M9PB60008ZP24HA7WYHDTRZM', 2, 'Respect maintainers', 'Ask, do not demand. Maintainers are often volunteers.'),
	('01M9PB6000NXMD67DFR5KMG1P5', '01M9PB6000BEHPASE5TR8WXC0R', 1, 'Show your own work', 'Post things you or your team built, and credit what you reused.'),
	('01M9PB60002WNTHZ1D4V2BN8Y9', '01M9PB6000BEHPASE5TR8WXC0R', 2, 'Lessons over pitches', 'Say what you learned. Pure ads and launch spam are removed.'),
	('01M9PB6000WZ5EWJAGKRDK9HZC', '01M9PB6000BEHPASE5TR8WXC0R', 3, 'Feedback should help', 'Be specific and kind, so the next version is better.'),
	('01M9PB6000FYZ8NVYM6CT1G812', '01M9PB6000T70R12S7Z5A4XTSH', 1, 'Critique the work, not the person', 'Say what works, what does not and why.'),
	('01M9PB6000C9E0JMPFZ6Z7GCV1', '01M9PB6000T70R12S7Z5A4XTSH', 2, 'Credit references', 'Name the designs, templates or kits you started from.'),
	('01M9PB60008F85GR6VT8CS16CP', '01M9PB6000RTADDD8EPBMMCDC6', 1, 'No question is too basic', 'Everyone starts somewhere. Answers should help, not mock.'),
	('01M9PB6000Q7NC4Y612Y9CB7DB', '01M9PB6000RTADDD8EPBMMCDC6', 2, 'Say what you tried', 'Include steps, errors and your setup.'),
	('01M9PB6000AJ638X46MSXVPVDQ', '01M9PB6000RTADDD8EPBMMCDC6', 3, 'Mark it solved', 'Pin the answer that helped so others can find it.'),
	('01M9PB6000CNGH7AS8NQVBSDB4', '01M9PB600002CBTXQQSCA60M5S', 1, 'Real roles only', 'Job posts name the company, location or remote, and whether it is paid.'),
	('01M9PB6000NKY60P3EHKNDSB4R', '01M9PB600002CBTXQQSCA60M5S', 2, 'No paid placement schemes', 'Posts that ask for money for jobs or internships are removed.'),
	('01M9PB6000ZD7S176FGWS3CR06', '01M9PB600002CBTXQQSCA60M5S', 3, 'Keep personal details private', 'Do not post phone numbers or addresses. Use DMs or official forms.'),
	('01M9PB6000VZTJSKQJYHJJ10F2', '01M9PB6000GGHNT6W42RARYAZ3', 1, 'Tech related', 'Memes should be about tech, coding or building.'),
	('01M9PB6000ATR3MS3M4EVYGF26', '01M9PB6000GGHNT6W42RARYAZ3', 2, 'Punch up, not down', 'No jokes that target a person, group or beginner.'),
	('01M9PB6000X9F73TX7D3P97QW8', '01M9PB6000GGHNT6W42RARYAZ3', 3, 'No reposts of the week', 'Search before posting a meme that is already doing the rounds.');

-- News: Tier B items stored before they got a brief are briefed on later runs.
CREATE INDEX news_items_unbriefed ON news_items (source_id, published_at) WHERE ai_brief IS NULL;
