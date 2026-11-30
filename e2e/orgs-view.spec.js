/* Orgs (Clients) view — flat-shell contract: no wrapping card around the
 * list, description lives in the page-header lead, search filters on the
 * wire, and a fetch failure renders a real error state — never "No clients."
 */
const { test, expect } = require('@playwright/test');
const { login, creds } = require('../tests/e2e/helpers/auth.js');

test.describe('orgs view flat shell', () => {
	test.beforeEach(async ({ page }) => {
		await login(page, creds());
	});

	test('header lead sits under the title, list has no wrapping card', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=orgs', { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-orglist .kzc-row, #kzc-orglist .kzc-empty-state').first().waitFor({ state: 'attached', timeout: 20000 });
		await expect(page.locator('.kzc-page-header__lead')).toHaveText(/portal/i);
		const parents = await page.evaluate(() => ({
			filter: document.querySelector('#kzc-body > .kzc-filter-grid') ? 'kzc-body' : null,
			orghead: document.getElementById('kzc-orghead')?.parentElement?.id ?? null,
			orglist: document.getElementById('kzc-orglist')?.parentElement?.id ?? null,
			cards: document.querySelectorAll('#kzc-body > .kzc-card').length,
		}));
		expect(parents).toEqual({ filter: 'kzc-body', orghead: 'kzc-body', orglist: 'kzc-body', cards: 0 });
	});

	test('search filters on the wire and narrows the list', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=orgs', { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-orglist .kzc-row').first().waitFor({ state: 'visible', timeout: 20000 });
		const before = await page.locator('#kzc-orglist .kzc-row').count();
		const term = 'zzz-no-such-client-zzz';
		const refetch = page.waitForResponse((r) => r.url().includes('/api/portal/orgs') && r.url().includes('q='), { timeout: 15000 });
		await page.fill('#kzc-q', term);
		await refetch;
		await expect(page.locator('#kzc-orglist .kzc-empty-state')).toBeVisible({ timeout: 15000 });
		expect(await page.locator('#kzc-orglist .kzc-row').count()).toBe(0);
		await page.fill('#kzc-q', '');
		await page.locator('#kzc-orglist .kzc-row').first().waitFor({ state: 'visible', timeout: 15000 });
		expect(await page.locator('#kzc-orglist .kzc-row').count()).toBe(before);
	});

	test('app-off rows render regular-weight titles, app-on stay bold', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=orgs', { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-orglist .kzc-row').first().waitFor({ state: 'visible', timeout: 20000 });
		const weights = await page.evaluate(() => {
			const out = { off: [], on: [] };
			for (const row of document.querySelectorAll('#kzc-orglist .kzc-row')) {
				const w = +getComputedStyle(row.querySelector('.kzc-row__title')).fontWeight;
				(row.classList.contains('kzc-row--off') ? out.off : out.on).push(w);
			}
			return out;
		});
		// fixture DB holds both states — assert each bucket actually ran
		expect(weights.off.length).toBeGreaterThan(0);
		expect(weights.on.length).toBeGreaterThan(0);
		expect(weights.off.every((w) => w === 400)).toBe(true);
		expect(weights.on.every((w) => w >= 600)).toBe(true);
	});

	test('fetch failure renders error state, never the empty-state copy', async ({ page }) => {
		await page.route('**/api/portal/orgs**', (route) => {
			if (route.request().method() === 'GET') {
				route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, message: 'gate forced failure' }) });
			} else {
				route.continue();
			}
		});
		await page.goto('/index.php/apps/kanzleicheck/?view=orgs', { waitUntil: 'domcontentloaded' });
		const errState = page.locator('#kzc-orglist .kzc-empty-state--error');
		await expect(errState).toBeVisible({ timeout: 20000 });
		await expect(errState).toContainText(/gate forced failure|Could not load|Mandanten konnten/i);
	});
});
