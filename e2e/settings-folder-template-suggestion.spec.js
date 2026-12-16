// Folder-layout suggestion: the preset starter tree is offered in the
// Documents settings card, one click fills the editor, and the layout is
// stored only on Save. The spec clears then restores the stored template
// so the fixture box is left untouched.
const { test, expect } = require('@playwright/test');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

test('documents settings offer the preset starter layout in one click', async ({ page }) => {
	test.skip(!hasCreds(), 'no creds');
	await login(page, creds());
	const token = await page.evaluate(() => (window.OC && OC.requestToken) || '');
	const headers = { requesttoken: token || '', 'content-type': 'application/json' };
	const putJson = (data) => page.request.put(`${APP}/api/portal/settings`, {
		headers, data: JSON.stringify(data),
	});
	const read = async () => (await (await page.request.get(`${APP}/api/portal/settings`)).json()).data.settings;

	const before = await read();
	expect(Array.isArray(before.docsFolderTemplateSuggestion)).toBeTruthy();
	expect(before.docsFolderTemplateSuggestion.length).toBeGreaterThan(0);
	try {
		const clear = await putJson({ docsFolderTemplate: [], docsWritablePaths: [] });
		expect(clear.ok()).toBeTruthy();

		await page.goto(`${APP}/settings/general`, { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('#s-ftree', { timeout: 20000 });
		await expect(page.locator('#s-fsuggest')).toBeVisible();
		await expect(page.locator('#s-ftree .kzc-ftree__row')).toHaveCount(0);

		await page.locator('#s-fsuggest').click();
		const sugg = before.docsFolderTemplateSuggestion;
		// every template line renders as one explorer row (nested lines included)
		await expect(page.locator('#s-ftree .kzc-ftree__row')).toHaveCount(sugg.length);
		// inserted trees land collapsed like a copied folder — the chevron drills in
		const twist = page.locator('#s-ftree .kzc-ftree__twist:not(.is-empty)').first();
		if (await twist.count()) {
			await expect(twist).toHaveAttribute('aria-expanded', 'false');
			await twist.click();
			await expect(twist).toHaveAttribute('aria-expanded', 'true');
		}
		// a suggested writable path shows its "read & write" state
		if (before.docsWritablePathsSuggestion.length) {
			const expected = before.docsWritablePathsSuggestion.length;
			const flagged = await page.locator('#s-ftree .kzc-ftree__wr.is-on').count();
			expect(flagged).toBe(expected);
		}

		// Save persists the merged layout
		const saved = page.waitForResponse(
			r => r.url().includes('/api/portal/settings') && r.request().method() === 'PUT');
		await page.locator('#kzc-settings-documents .kzc-actions .kzc-btn--primary').first().click();
		await saved;
		const after = await read();
		expect([...after.docsFolderTemplate].sort()).toEqual([...sugg].sort());
		expect([...after.docsWritablePaths].sort()).toEqual([...before.docsWritablePathsSuggestion].sort());
	} finally {
		await putJson({
			docsFolderTemplate: before.docsFolderTemplate,
			docsWritablePaths: before.docsWritablePaths,
		});
	}
});
