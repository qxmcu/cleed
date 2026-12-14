import { describe, expect, it } from 'vitest';
import { channelEnabled } from '#lib/server/notify/events.ts';

describe('private messages and Discord (bug hunt 7·H5)', () => {
	it('never sends DM events to Discord, even if a pref says so', () => {
		expect(channelEnabled({}, 'dm', 'discord')).toBe(false);
		expect(channelEnabled({ notify: { dm: { discord: true } } }, 'dm', 'discord')).toBe(false);
		expect(channelEnabled({}, 'dm', 'telegram')).toBe(true);
		expect(channelEnabled({}, 'reply', 'discord')).toBe(true);
	});
});
