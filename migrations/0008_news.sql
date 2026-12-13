-- Phase 6: News (blueprint › News page; build-spec › Screens › News, API › News). Additive only.

ALTER TABLE news_items ADD COLUMN slug TEXT;
-- The feed's own author or licence credit line for Tier A items (e.g. "GOV.UK, OGL v3.0").
ALTER TABLE news_sources ADD COLUMN credit TEXT;
ALTER TABLE news_sources ADD COLUMN last_item_at INTEGER;

-- One row per (topic, item) so filter chips and For you read through an index instead of
-- scanning JSON. Kept in step with news_items.topics by triggers.
CREATE TABLE news_topics (
	topic TEXT NOT NULL,
	published_at INTEGER NOT NULL,
	item_seq INTEGER NOT NULL REFERENCES news_items (seq) ON DELETE CASCADE,
	PRIMARY KEY (topic, published_at, item_seq)
) STRICT, WITHOUT ROWID;
CREATE INDEX news_topics_item ON news_topics (item_seq);

INSERT INTO news_topics (topic, published_at, item_seq)
	SELECT j.value, n.published_at, n.seq FROM news_items n, json_each(n.topics) j;

CREATE TRIGGER news_topics_ai AFTER INSERT ON news_items BEGIN
	INSERT OR IGNORE INTO news_topics (topic, published_at, item_seq)
		SELECT value, NEW.published_at, NEW.seq FROM json_each(NEW.topics);
END;
CREATE TRIGGER news_topics_au AFTER UPDATE OF topics, published_at ON news_items BEGIN
	DELETE FROM news_topics WHERE item_seq = NEW.seq;
	INSERT OR IGNORE INTO news_topics (topic, published_at, item_seq)
		SELECT value, NEW.published_at, NEW.seq FROM json_each(NEW.topics);
END;
CREATE TRIGGER news_topics_ad AFTER DELETE ON news_items BEGIN
	DELETE FROM news_topics WHERE item_seq = OLD.seq;
END;

-- "Less like this" hides the item for that member (and lowers the topic weight in interests).
CREATE TABLE news_hidden (
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	item_id TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (user_id, item_id)
) STRICT, WITHOUT ROWID;

-- When a member's read tally was last synced (once per browser session; adults who opted in).
ALTER TABLE users ADD COLUMN news_synced_at INTEGER;

CREATE INDEX posts_news_live ON posts (news_item_id, created_at) WHERE news_item_id IS NOT NULL;

-- Allowlisted sources (blueprint › News page). Members can't add feeds. Admins edit this list in
-- /admin/news-sources; the ingest job only fetches enabled rows.
INSERT OR IGNORE INTO news_sources (id, name, url, tier, licence, topic, weight, enabled, credit) VALUES
	('pib', 'PIB press releases', 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3', 'A',
	 'PIB allows free reproduction of its releases if reproduced accurately and not in a misleading context.', 'india_tech', 1.2, 1,
	 'Press Information Bureau, Government of India'),
	('govuk', 'GOV.UK announcements', 'https://www.gov.uk/search/news-and-communications.atom', 'A',
	 'Open Government Licence v3.0. Contains public sector information licensed under the OGL.', 'startups', 0.8, 1,
	 'GOV.UK, Open Government Licence v3.0'),
	('cisa', 'CISA advisories', 'https://www.cisa.gov/cybersecurity-advisories/all.xml', 'A',
	 'US federal government work, public domain in the US.', 'security', 1.1, 1,
	 'Cybersecurity and Infrastructure Security Agency (CISA)'),
	('ghsa', 'GitHub Advisory Database', 'https://api.github.com/advisories?type=reviewed&per_page=20', 'A',
	 'GitHub Advisory Database, CC BY 4.0. Credit GitHub and link the advisory.', 'security', 1.0, 1,
	 'GitHub Advisory Database, CC BY 4.0'),
	('arxiv-ai', 'arXiv: Artificial Intelligence', 'https://rss.arxiv.org/rss/cs.AI', 'A',
	 'arXiv metadata (titles and abstracts) is CC0. Abstract only; the paper stays on arXiv.', 'research', 0.9, 1,
	 'arXiv, metadata CC0'),
	('arxiv-cr', 'arXiv: Cryptography and Security', 'https://rss.arxiv.org/rss/cs.CR', 'A',
	 'arXiv metadata (titles and abstracts) is CC0. Abstract only; the paper stays on arXiv.', 'research', 0.8, 1,
	 'arXiv, metadata CC0'),
	('github-blog', 'GitHub Blog', 'https://github.blog/feed/', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'open_source', 1.0, 1, NULL),
	('cloudflare-blog', 'Cloudflare Blog', 'https://blog.cloudflare.com/rss/', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'web', 1.0, 1, NULL),
	('google-dev', 'Google Developers Blog', 'https://developers.googleblog.com/feeds/posts/default', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'web', 0.9, 1, NULL),
	('openai', 'OpenAI News', 'https://openai.com/news/rss.xml', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'ai', 1.0, 1, NULL),
	('mozilla-hacks', 'Mozilla Hacks', 'https://hacks.mozilla.org/feed/', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'web', 0.9, 1, NULL),
	('rust-blog', 'Rust Blog', 'https://blog.rust-lang.org/feed.xml', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'open_source', 0.9, 1, NULL),
	('python-blog', 'Python Insider', 'https://blog.python.org/feeds/posts/default', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'open_source', 0.9, 1, NULL),
	('node-blog', 'Node.js Blog', 'https://nodejs.org/en/feed/blog.xml', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'web', 0.9, 1, NULL),
	('the-hindu-tech', 'The Hindu: Technology', 'https://www.thehindu.com/sci-tech/technology/feeder/default.rss', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'india_tech', 1.0, 1, NULL),
	('bbc-tech', 'BBC News: Technology', 'https://feeds.bbci.co.uk/news/technology/rss.xml', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'startups', 0.9, 1, NULL),
	('ars', 'Ars Technica', 'https://feeds.arstechnica.com/arstechnica/index', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'hardware', 0.9, 1, NULL),
	('verge', 'The Verge', 'https://www.theverge.com/rss/index.xml', 'B',
	 'Headline, feed excerpt, AI brief and link only.', 'startups', 0.8, 1, NULL),
	('hn', 'Hacker News front page', 'https://news.ycombinator.com/rss', 'B',
	 'Headline and link only (the feed has no excerpt).', 'startups', 0.8, 1, NULL);
