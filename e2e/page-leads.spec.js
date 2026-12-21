/* Every staff page keeps a subtitle under the title. */
const { test, expect } = require('@playwright/test');
const { login, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

const PAGES = [
	'/',
	'/?view=inbox',
	'/?view=board',
	'/?view=intake',
	'/?view=intake&tab=requests',
	'/?view=intake&tab=holds',
	'/?view=intake&tab=forms',
	'/?view=orgs',
	'/?view=orgs&tab=people',
	'/settings/general',
	'/settings/mail',
	'/settings/license',
	'/settings/about',
	'/settings/transfer',
];

test.describe('staff page subtitles', () => {
	test.beforeEach(async ({ page }) => {
		await login(page, creds());
	});

	test('every admin page has a subtitle under the title', async ({ page }) => {
		for (const path of PAGES) {
			await page.goto(APP + path, { waitUntil: 'domcontentloaded' });
			const title = page.locator('#kzc-page-title');
			const lead = page.locator('.kzc-page-header__lead');
			await expect(title, path).toBeVisible({ timeout: 20000 });
			await expect(lead, path).toBeVisible();
			const titleText = (await title.innerText()).trim();
			const leadText = (await lead.innerText()).trim();
			expect(titleText.length, path).toBeGreaterThan(0);
			expect(leadText.length, path).toBeGreaterThan(12);
			expect(leadText, path).not.toBe(titleText);
		}
	});

	test('a client file and a chat keep their own subtitle', async ({ page }) => {
		await page.goto(APP + '/?view=orgs', { waitUntil: 'domcontentloaded' });
		const client = page.locator('#kzc-orglist .kzc-row').first();
		await client.waitFor({ state: 'visible', timeout: 20000 });
		await client.click();
		await expect(page.locator('.kzc-page-header__lead')).toHaveText(/Contacts, documents|Kontakte, Dokumente/);

		await page.goto(APP + '/?view=inbox', { waitUntil: 'domcontentloaded' });
		const chat = page.locator('#kzc-body .kzc-list .kzc-row').first();
		await chat.waitFor({ state: 'visible', timeout: 20000 });
		await chat.click();
		await expect(page.locator('.kzc-page-header__lead')).toHaveText(/conversation with this client|Gespräch mit diesem Mandanten/);
	});
});
