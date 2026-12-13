// Policy pages: every page in the spec's list exists, parses, carries a version, an effective
// date, a summary and a changelog entry, and shows the draft banner until reviewed.
import { compareVersions, POLICY, policyOutdated } from '../../src/lib/shared/policy.ts';
import { describe, expect, it } from 'vitest';
import { LEGAL_ORDER, legalDoc, legalIndex, parseLegal } from '#lib/server/legal.ts';

describe('legal pages', () => {
	it('has all 18 policy pages (17 under /legal plus Promises), each complete', () => {
		expect(LEGAL_ORDER).toHaveLength(17);
		expect(legalIndex()).toHaveLength(17);
		for (const slug of [...LEGAL_ORDER, 'promises']) {
			const d = legalDoc(slug);
			expect(d, slug).not.toBeNull();
			expect(d!.version).toMatch(/^\d+\.\d+$/);
			expect(d!.effective).toMatch(/^\d{4}-\d{2}-\d{2}$/);
			expect(d!.summary.length).toBeGreaterThan(10);
			expect(d!.changelog[0]?.version).toBe(d!.version);
			expect(d!.draft).toBe(true);
			expect(d!.html).not.toContain('Changelog');
		}
	});

	it('keeps the Terms and Privacy versions in step with the consent versions', () => {
		expect(legalDoc('terms')!.version).toBe(POLICY.terms.current);
		expect(legalDoc('privacy')!.version).toBe(POLICY.privacy_core.current);
		expect(compareVersions(POLICY.terms.required, POLICY.terms.current)).toBeLessThanOrEqual(0);
		expect(compareVersions('1.10', '1.9')).toBe(1);
		expect(policyOutdated({ termsVersion: '0.9', privacyVersion: '1.0' })).toBe(true);
		expect(policyOutdated({ termsVersion: null, privacyVersion: null })).toBe(false);
	});

	it('renders Markdown without raw HTML and rejects files without front matter', () => {
		const d = parseLegal(
			'x',
			'---\ntitle: X\nversion: 1.0\neffective: 2026-01-01\nsummary: A test page here\n---\n\n<script>x</script>\n\n## Changelog\n\n- **1.0 (1 Jan 2026):** First.\n'
		);
		expect(d.html).not.toContain('<script');
		expect(() => parseLegal('y', 'no header')).toThrow();
	});
});
