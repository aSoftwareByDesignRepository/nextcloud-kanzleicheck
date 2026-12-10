// @ts-check
/**
 * People list: the working filter is everyone who can still be managed
 * (active and disabled). Erased people are a second filter, applied by the
 * server, still searchable, and Export-only. Read-only against the fixture
 * identities — nothing is disabled or erased here.
 */
const { test, expect } = require('@playwright/test');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

test('people filters are server-side and erased rows stay export-only', async ({ page }) => {
	test.skip(!hasCreds(), 'no creds');
	await login(page, creds());

	const liveRes = await page.request.get(APP + '/api/portal/identities');
	expect(liveRes.status()).toBe(200);
	const live = await liveRes.json();
	expect(live.success).toBe(true);
	const liveRows = live.data.identities;
	const liveTotal = live.data.total;
	expect(live.data.scope).toBe('live');
	expect(live.data.limit).toBe(50);
	expect(live.data.offset).toBe(0);
	expect(liveTotal).toBe(live.data.counts.live);
	expect(liveRows.length).toBeLessThanOrEqual(50);
	expect(liveRows.length).toBe(Math.min(50, liveTotal));
	for (const row of liveRows) {
		expect(row.status).not.toBe('erased');
	}

	const erasedRes = await page.request.get(APP + '/api/portal/identities?scope=erased');
	expect(erasedRes.status()).toBe(200);
	const erased = await erasedRes.json();
	expect(erased.success).toBe(true);
	expect(erased.data.scope).toBe('erased');
	expect(erased.data.total).toBe(erased.data.counts.erased);
	expect(erased.data.counts.live).toBe(live.data.counts.live);
	for (const row of erased.data.identities) {
		expect(row.status).toBe('erased');
	}

	const rejected = await page.request.get(APP + '/api/portal/identities?scope=disabled');
	expect(rejected.status()).toBe(400);
	const rejectedBody = await rejected.json();
	expect(rejectedBody.success).toBe(false);
	expect(rejectedBody.fields.scope).toBe('invalid');

	const negative = await page.request.get(APP + '/api/portal/identities?offset=-1');
	expect(negative.status()).toBe(400);
	expect((await negative.json()).fields.offset).toBe('invalid');

	const huge = await page.request.get(APP + '/api/portal/identities?offset=10001');
	expect(huge.status()).toBe(400);

	const scientific = await page.request.get(APP + '/api/portal/identities?offset=2e3');
	expect(scientific.status()).toBe(400);

	if (liveTotal > 50) {
		const page2 = await page.request.get(APP + '/api/portal/identities?offset=50');
		expect(page2.status()).toBe(200);
		const body = await page2.json();
		expect(body.data.offset).toBe(50);
		expect(body.data.total).toBe(liveTotal);
		const ids = new Set(liveRows.map((row) => row.id));
		for (const row of body.data.identities) {
			expect(ids.has(row.id)).toBe(false);
			expect(row.status).not.toBe('erased');
		}
	}

	const firstPaint = page.waitForResponse((res) => res.url().includes('/api/portal/identities?') && res.url().includes('scope=live'));
	await page.goto(APP + '/?view=people');
	expect((await firstPaint).status()).toBe(200);
	const group = page.locator('.kzc-quick-filters [role="radiogroup"]');
	await expect(group).toBeVisible();
	const liveBtn = group.locator('[data-value="live"]');
	const erasedBtn = group.locator('[data-value="erased"]');
	await expect(liveBtn).toHaveAttribute('aria-pressed', 'true');
	await expect(erasedBtn).toHaveAttribute('aria-pressed', 'false');
	await expect(page.locator('#kzc-plist')).toBeVisible();
	await expect(page.locator('.kzc-card', { hasText: /Identit/ })).toHaveCount(0);

	if (live.data.counts.erased > 0) {
		await expect(page.locator('#kzc-plist')).not.toContainText('erased-');
		const erasedPaint = page.waitForResponse((res) => res.url().includes('scope=erased') && !res.url().includes('___no_such_person___'));
		await erasedBtn.click();
		expect((await erasedPaint).status()).toBe(200);
		await expect(erasedBtn).toHaveAttribute('aria-pressed', 'true');
		await expect(liveBtn).toHaveAttribute('aria-pressed', 'false');
		await expect(page.locator('#kzc-plist')).toContainText('erased-');
		const row = page.locator('#kzc-plist .kzc-dev').first();
		await expect(row.getByRole('button', { name: /Export|Exportieren/ })).toBeVisible();
		await expect(row.getByRole('button', { name: /Disable|Deaktivieren|Enable|Aktivieren|Erase|Löschen/ })).toHaveCount(0);
	} else {
		const erasedPaint = page.waitForResponse((res) => res.url().includes('scope=erased'));
		await erasedBtn.click();
		expect((await erasedPaint).status()).toBe(200);
		await expect(page.locator('#kzc-plist .kzc-empty-state')).toBeVisible();
	}

	if (liveTotal > 50) {
		await liveBtn.click();
		await expect(page.locator('#kzc-ppager')).toContainText(/Page|Seite/);
		await expect(page.locator('#kzc-ppager').getByRole('button', { name: /Next|Weiter/ })).toBeEnabled();
	}

	const searched = page.waitForResponse((res) => res.url().includes('/api/portal/identities') && res.url().includes('___no_such_person___'));
	await page.locator('#kzc-pq').fill('___no_such_person___');
	const searchedRes = await searched;
	expect(searchedRes.status()).toBe(200);
	const searchedBody = await searchedRes.json();
	expect(searchedBody.data.counts.live).toBe(0);
	expect(searchedBody.data.counts.erased).toBe(0);
	expect(searchedBody.data.identities).toEqual([]);
	await expect(page.locator('#kzc-plist .kzc-empty-state')).toBeVisible();
	await expect(liveBtn).toContainText('(0)');
	await expect(erasedBtn).toContainText('(0)');
});
