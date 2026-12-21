// General settings opens with access and sign-in, then appearance,
// documents and diagnostics. Old /settings/access, /settings/documents
// and /settings/diagnostics addresses redirect onto those sections.
// The nav no longer lists them as their own pages.
const { test, expect } = require('@playwright/test');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

test('general settings combines documents and diagnostics', async ({ page }) => {
	test.skip(!hasCreds(), 'no creds');
	await login(page, creds());
	await page.goto(`${APP}/settings/general`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#d-restr', { timeout: 20000 });
	await expect(page.locator('#kzc-settings-save')).toBeVisible();
	await expect(page.locator('#kzc-settings-access .kzc-btn--primary')).toHaveCount(0);
	await expect(page.locator('#kzc-settings-signin .kzc-btn--primary')).toHaveCount(0);
	await expect(page.locator('#kzc-settings-appearance .kzc-btn--primary')).toHaveCount(0);
	await expect(page.locator('#kzc-settings-access')).toBeVisible();
	await expect(page.locator('#kzc-settings-signin')).toBeVisible();
	await expect(page.locator('#s-ttl')).toBeVisible();
	const tops = await page.evaluate(() => ['kzc-settings-access', 'kzc-settings-signin', 'kzc-settings-appearance'].map(id => document.getElementById(id).getBoundingClientRect().top));
	expect(tops[0]).toBeLessThan(tops[1]);
	expect(tops[1]).toBeLessThan(tops[2]);
	const inView = () => page.locator('#kzc-settings-save').evaluate(el => {
		const r = el.getBoundingClientRect();
		return r.top >= 0 && r.bottom <= window.innerHeight && r.height >= 44;
	});
	expect(await inView()).toBe(true);
	await page.locator('#kzc-settings-diagnostics').evaluate(el => el.scrollIntoView({ block: 'end' }));
	expect(await inView()).toBe(true);
	await expect(page.locator('#s-label')).toBeVisible();
	await expect(page.locator('#kzc-settings-documents')).toBeVisible();
	await expect(page.locator('#s-max')).toBeVisible();
	await expect(page.locator('#s-root-pick')).toBeVisible();
	await expect(page.locator('#s-inbf')).toBeVisible();
	await expect(page.locator('#s-pubf')).toBeVisible();
	await expect(page.locator('#s-ftree')).toBeVisible();
	await expect(page.locator('#s-fadd')).toBeVisible();
	await expect(page.locator('#s-audit')).toBeVisible();
	await expect(page.locator('#kzc-settings-diagnostics')).toBeVisible();
	await expect(page.locator('#s-poll')).toBeVisible();
	await expect(page.locator('#kzc-settings-dirty')).toBeHidden();
	const poll = page.locator('#s-poll');
	const pollValue = await poll.inputValue();
	await poll.fill(String(Number(pollValue) + 1));
	await expect(page.locator('#kzc-settings-dirty')).toHaveText('Unsaved changes!');
	await poll.fill(pollValue);
	await expect(page.locator('#kzc-settings-dirty')).toBeHidden();
	await expect(page.locator('#kzc-settings-pages a[href$="/settings/documents"]')).toHaveCount(0);
	await expect(page.locator('#kzc-settings-pages a[href$="/settings/diagnostics"]')).toHaveCount(0);
	await expect(page.locator('#kzc-settings-pages a[href$="/settings/mail"]')).toHaveCount(1);
	await expect(page.locator('#kzc-settings-pages a[href$="/settings/access"]')).toHaveCount(0);

	await page.goto(`${APP}/settings/access`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#kzc-settings-access-h', { timeout: 20000 });
	await expect(page).toHaveURL(/\/settings\/general#kzc-settings-access$/);
	await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('kzc-settings-access-h');

	await page.goto(`${APP}/settings/documents`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#kzc-settings-documents-h', { timeout: 20000 });
	await expect(page).toHaveURL(/\/settings\/general#kzc-settings-documents$/);
	await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('kzc-settings-documents-h');

	await page.goto(`${APP}/settings/diagnostics`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#kzc-settings-diagnostics-h', { timeout: 20000 });
	await expect(page).toHaveURL(/\/settings\/general#kzc-settings-diagnostics$/);
	await expect.poll(() => page.evaluate(() => document.activeElement && document.activeElement.id)).toBe('kzc-settings-diagnostics-h');

	await page.goto(`${APP}/settings/nope`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#s-preset', { timeout: 20000 });
	expect(new URL(page.url()).hash).toBe('');
	expect(page.url()).toContain('/settings/general');

	// Two saves on one page write different keys. Replay the current values
	// together and confirm neither save blanks the other.
	const token = await page.evaluate(() => (window.OC && OC.requestToken) || '');
	const read = async () => (await (await page.request.get(`${APP}/api/portal/settings`)).json()).data.settings;
	const before = await read();
	const headers = { requesttoken: token || '' };
	const [appearance, diagnostics] = await Promise.all([
		page.request.put(`${APP}/api/portal/settings`, {
			headers,
			data: { preset: before.preset, providerLabel: before.providerLabel },
		}),
		page.request.put(`${APP}/api/portal/settings`, {
			headers,
			data: { pollMs: before.pollMs },
		}),
	]);
	expect(appearance.ok()).toBeTruthy();
	expect(diagnostics.ok()).toBeTruthy();
	const after = await read();
	expect(String(after.preset)).toBe(String(before.preset));
	expect(String(after.providerLabel)).toBe(String(before.providerLabel));
	expect(String(after.pollMs)).toBe(String(before.pollMs));
	expect(String(after.uploadMaxMb)).toBe(String(before.uploadMaxMb));
});
