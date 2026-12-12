import { defineConfig } from '@playwright/test';

// Cleed is tested at the three widths from CLAUDE.md: phone, tablet, desktop.
export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.test.ts',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: { baseURL: 'http://localhost:4173', trace: 'off' },
	webServer: {
		command: 'pnpm build && pnpm preview --port 4173 --strictPort',
		port: 4173,
		reuseExistingServer: !process.env.CI,
		timeout: 180_000
	},
	projects: [
		{ name: 'phone-360', use: { viewport: { width: 360, height: 780 } } },
		{ name: 'tablet-768', use: { viewport: { width: 768, height: 1024 } } },
		{ name: 'desktop-1440', use: { viewport: { width: 1440, height: 900 } } }
	]
});
