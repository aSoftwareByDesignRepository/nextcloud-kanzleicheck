// @ts-check
/**
 * Personen is a pill on Mandanten. The working list is everyone who can
 * still be managed. The server still keeps an erased scope, and the page
 * never asks for it. Read-only — nothing is disabled or erased here.
 */
const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

test('people list is the Mandanten pill and never shows erased rows', async ({ page }) => {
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

	const firstPaint = page.waitForResponse((res) => res.url().includes('/api/portal/identities?') && res.url().includes('scope=live') && !res.url().includes('scope=erased'));
	await page.goto(APP + '/?view=people');
	expect((await firstPaint).status()).toBe(200);
	await expect(page).toHaveURL(/view=orgs&tab=people/);
	await expect(page.locator('#app-navigation a[href*="view=people"]')).toHaveCount(0);
	await expect(page.locator('#app-navigation a[href*="view=orgs"]')).toHaveAttribute('aria-current', 'page');
	const group = page.locator('#kzc-directory-sec').locator('xpath=..').locator('[role="radiogroup"]');
	await expect(group).toBeVisible();
	const clientsBtn = group.locator('[data-value="clients"]');
	const peopleBtn = group.locator('[data-value="people"]');
	await expect(peopleBtn).toHaveAttribute('aria-pressed', 'true');
	await expect(clientsBtn).toHaveAttribute('aria-pressed', 'false');
	await expect(group.locator('[data-value="erased"]')).toHaveCount(0);
	await expect(page.locator('#kzc-plist')).toBeVisible();
	await expect(page.locator('.kzc-card', { hasText: /Identit/ })).toHaveCount(0);
	await expect(page.locator('#kzc-plist')).not.toContainText('erased-');
	const row = page.locator('#kzc-plist .kzc-dev').first();
	if (liveRows.length > 0) {
		await expect(row.locator('button[data-kzc-action="export"]')).toBeVisible();
		await expect(row.locator('.kzc-people-orgs')).toBeVisible();
	}

	if (liveTotal > 50) {
		await expect(page.locator('#kzc-ppager')).toContainText(/Page|Seite/);
		await expect(page.locator('#kzc-ppager button[data-kzc-action="people-next"]')).toBeEnabled();
	}

	const searched = page.waitForResponse((res) => res.url().includes('/api/portal/identities') && res.url().includes('scope=live') && res.url().includes('___no_such_person___'));
	await page.locator('#kzc-pq').fill('___no_such_person___');
	const searchedRes = await searched;
	expect(searchedRes.status()).toBe(200);
	const searchedBody = await searchedRes.json();
	expect(searchedBody.data.scope).toBe('live');
	expect(searchedBody.data.counts.live).toBe(0);
	expect(searchedBody.data.identities).toEqual([]);
	await expect(page.locator('#kzc-plist .kzc-empty-state')).toBeVisible();

	await clientsBtn.click();
	await expect(page).toHaveURL(/view=orgs(?!.*tab=people)/);
	await expect(page.locator('#kzc-orglist')).toBeVisible();
	await expect(page.locator('#kzc-plist')).toHaveCount(0);
	await expect(clientsBtn).toHaveAttribute('aria-pressed', 'true');

	await peopleBtn.click();
	await expect(page).toHaveURL(/tab=people/);
	await expect(page.locator('#kzc-plist')).toBeVisible();
	await page.goBack();
	await expect(page.locator('#kzc-orglist')).toBeVisible();
	await page.goForward();
	await expect(page.locator('#kzc-plist')).toBeVisible();

	if (liveRows.length > 0) {
		const actions = page.locator('#kzc-plist .kzc-dev').first();
		await expect(actions.locator('[data-kzc-action="identity-toggle"]')).toHaveClass(/kzc-btn--secondary/);
		await expect(actions.locator('[data-kzc-action="export"]')).toHaveClass(/kzc-btn--secondary/);
		await expect(actions.locator('[data-kzc-action="erase"]')).toHaveClass(/kzc-btn--danger/);
		await actions.locator('[data-kzc-action="erase"]').click();
		const dialog = page.locator('dialog.kzc-dialog');
		await expect(dialog).toBeVisible();
		await expect(dialog.locator('[data-kzc-action="identity-download"]')).toHaveClass(/kzc-btn--secondary/);
		await expect(dialog.locator('.kzc-dialog__cancel')).toHaveClass(/kzc-btn--secondary/);
		const eraseBtn = dialog.locator('.kzc-btn--danger');
		await expect(eraseBtn).toBeVisible();
		const fill = await eraseBtn.evaluate((node) => getComputedStyle(node).backgroundColor);
		expect(fill === 'transparent' || fill === 'rgba(0, 0, 0, 0)').toBe(false);
		await dialog.locator('.kzc-dialog__cancel').click();
		await expect(dialog).toBeHidden();
	}

	const axe = await new AxeBuilder({ page }).include('#kzc-staff-view').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
	expect(axe.violations).toEqual([]);

	await page.setViewportSize({ width: 390, height: 700 });
	const overflow = await page.locator('#kzc-staff-view').evaluate((node) => node.scrollWidth - node.clientWidth);
	expect(overflow).toBeLessThanOrEqual(1);
});
