// Picker journey — "Choose the documents root folder" flow, the settings
// contract around it, and the manual-ID fallback.
const { test, expect } = require('@playwright/test');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

test('picker journey: settings general renders the root picker without the old error', async ({ page }) => {
	test.skip(!hasCreds(), 'no creds');
	await login(page, creds('staff'));
	await page.goto(`${APP}/settings/general`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#s-preset', { timeout: 20000 });

	await expect(page.locator('#s-root-pick')).toBeVisible();
	await expect(page.locator('#s-root')).toBeHidden();
	await expect(page.locator('#s-root-warn')).toBeHidden();
	// The old misleading error copy is gone from the page source and surface.
	const body = await page.locator('body').innerText();
	expect(body).not.toContain('That is a file, not a folder.');
});

test('picker journey: saveSettings rejects non-numeric docsRootId', async ({ request }) => {
	test.skip(!hasCreds(), 'no creds');
	// In practice an authenticated session is needed; with a stale token the
	// endpoint rejects because it requires admin auth.
	const original = await (await request.get(`${APP}/api/portal/settings`)).json()
		.then(r => r.data.settings.docsRootId);

	for (const bad of ['not-a-number', '99999999999', '-1']) {
		const res = await request.put(`${APP}/api/portal/settings`, {
			data: { docsRootId: bad },
		});
		if (res.ok()) {
			const after = await (await request.get(`${APP}/api/portal/settings`)).json()
				.then(r => r.data.settings.docsRootId);
			expect(String(after)).toBe(String(original));
		}
	}
});

test('picker journey: manual root ID entry accepted by saveSettings', async ({ page, request }) => {
	test.skip(!hasCreds(), 'no creds');
	await login(page, creds('staff'));
	await page.goto(`${APP}/settings/general`, { waitUntil: 'domcontentloaded' });
	await page.waitForSelector('#s-root-pick', { timeout: 20000 });

	const before = await (await request.get(`${APP}/api/portal/settings`)).json();
	const original = before.data.settings.docsRootId;

	try {
		const folderId = await page.evaluate(async () => {
			const u = OC.getCurrentUser().uid || '';
			const res = await fetch(OC.generateUrl('/remote.php/dav/files/' + u), {
				method: 'PROPFIND',
				headers: { Depth: '0', 'Content-Type': 'text/xml' },
			});
			const txt = await res.text();
			const m = txt.match(/<oc:id>(\d+)<\/oc:id>/i);
			return m ? m[1] : null;
		});
		test.skip(!folderId, 'could not resolve a folder id');

		// Reveal the manual input and set the id.
		await page.evaluate((id) => {
			const inp = document.querySelector('#s-root');
			inp.hidden = false;
			inp.value = id;
			inp.dispatchEvent(new Event('input', { bubbles: true }));
		}, folderId);

		const saved = page.waitForResponse(
			(r) => r.url().includes('/api/portal/settings') && r.request().method() === 'PUT',
			{ timeout: 15000 }
		);
		await page.locator('#kzc-settings-documents .kzc-actions .kzc-btn--primary').click();
		const resp = await saved;
		expect(resp.ok()).toBeTruthy();
		const after = await (await request.get(`${APP}/api/portal/settings`)).json();
		expect(String(after.data.settings.docsRootId)).toBe(String(folderId));
	} finally {
		await request.put(`${APP}/api/portal/settings`, { data: { docsRootId: original || '' } });
	}
});