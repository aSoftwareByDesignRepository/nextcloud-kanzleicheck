// @ts-check
/**
 * Staff conversation composer layout — full-width textarea inside a light-grey
 * composer tray, ≥3 rows that scrolls beyond, Enter sends, Shift+Enter
 * newlines without sending.
 */
const { test, expect } = require('@playwright/test');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const BASE = (process.env.NC_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const authed = hasCreds();
let orgId = 0;

function api(request) {
	const { username, password } = creds();
	const auth = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
	return (method, u, data) => request.fetch(`${BASE}${APP}${u}`, {
		method, data, headers: { Authorization: auth },
	}).then(async (r) => {
		const body = await r.text();
		return body ? JSON.parse(body) : { success: r.ok };
	});
}

test.describe('staff conversation composer', () => {
	test.beforeAll(async ({ request }) => {
		test.skip(!authed, 'no creds');
		const call = api(request);
		const tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
		const created = await call('POST', '/api/portal/orgs', { name: `Composer Mandat ${tag}`, ref: `COMP-${tag}`, kind: 'company' });
		orgId = created && created.data && created.data.org ? created.data.org.id : 0;
		test.skip(!(orgId > 0), 'seed failed');
		const seed = await call('POST', `/api/portal/orgs/${orgId}/messages`, { body: 'eingang', clientUuid: crypto.randomUUID() });
		expect(seed.data.message.id).toBeGreaterThan(0);
	});

	test.afterAll(async ({ request }) => {
		if (orgId > 0) await api(request)('POST', `/api/portal/orgs/${orgId}/offboard`, {});
	});

	test('textarea spans the grey composer tray, ≥3 rows, scrolls beyond', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox&org=${orgId}`, { waitUntil: 'domcontentloaded' });
		const cf = page.locator('#kzc-cf');
		const cm = page.locator('#kzc-cm');
		const btn = cf.locator('button.kzc-btn--primary'); // send: toolbar/attach buttons live in the same form
		await cm.waitFor({ state: 'visible', timeout: 15000 });

		await expect(cm).toHaveJSProperty('tagName', 'TEXTAREA');
		await expect(cm).toHaveAttribute('rows', '3');
		await expect(page.locator('#kzc-page-actions').getByRole('button', { name: 'All messages' })).toBeVisible();
		await expect(page.locator('.kzc-card--chat .kzc-card__header')).toHaveCount(0);
		const search = page.locator('#kzc-msgsearch');
		const msgs = page.locator('#kzc-msgs');
		await expect(search).toBeVisible();
		const [searchBox, msgsBox] = await Promise.all([search.boundingBox(), msgs.boundingBox()]);
		if (!searchBox || !msgsBox) throw new Error('chat column missing');
		expect(searchBox.y).toBeLessThan(msgsBox.y);
		const viewport = page.viewportSize();
		const dock = await cf.boundingBox();
		if (!dock || !viewport) throw new Error('composer box missing');
		expect(dock.y + dock.height).toBeLessThanOrEqual(viewport.height + 1);
		expect(await msgs.evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
		const [cmBox, cfBox, btnBox] = await Promise.all([cm.boundingBox(), cf.boundingBox(), btn.boundingBox()]);
		if (!cmBox || !cfBox || !btnBox) throw new Error('composer box missing');
		// ≥3 rows visible from the start (rows="3" → ~3 lines + padding)
		expect(cmBox.height).toBeGreaterThanOrEqual(60);
		// field spans the tray: starts at the left padding, button is the only
		// thing right of it (button + gaps + padding stay under ~20%)
		expect(cmBox.x - cfBox.x).toBeLessThanOrEqual(16);
		expect(cmBox.width / cfBox.width).toBeGreaterThan(0.80);
		expect(cfBox.x + cfBox.width - (btnBox.x + btnBox.width)).toBeLessThan(16);

		// composer tray carries a light-grey surface (theme-safe color-mix tint,
		// near-equal channels, clearly lighter than ink). Chromium serializes
		// color-mix() as `color(srgb r g b / a)` with 0..1 channels; accept the
		// legacy rgb() form too.
		const bg = await cf.evaluate((el) => getComputedStyle(el).backgroundColor);
		let ch, alpha;
		const srgb = bg.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
		const rgb = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
		if (srgb) { ch = [+srgb[1], +srgb[2], +srgb[3]]; alpha = srgb[4]; }
		else if (rgb) { ch = [+rgb[1] / 255, +rgb[2] / 255, +rgb[3] / 255]; alpha = rgb[4]; }
		else throw new Error(`composer bg not a color: ${bg}`);
		expect(alpha === undefined || +alpha > 0).toBe(true);
		expect(Math.max(...ch) - Math.min(...ch)).toBeLessThan(0.05);
		expect(Math.min(...ch)).toBeGreaterThan(0.75);

		// scrollable past the visible rows
		await cm.fill(['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'].join('\n'));
		expect(await cm.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
	});

	test('Enter sends, Shift+Enter adds a newline without sending', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox&org=${orgId}`, { waitUntil: 'domcontentloaded' });
		const cm = page.locator('#kzc-cm');
		await cm.waitFor({ state: 'visible', timeout: 15000 });

		await cm.fill('zeile eins\nzeile zwei');
		await cm.press('Enter');
		await page.locator('.kzc-msg', { hasText: 'zeile eins' }).waitFor({ state: 'visible', timeout: 15000 });
		await expect(cm).toHaveValue('');

		const before = await page.locator('.kzc-msg').count();
		await cm.fill('draft');
		await cm.press('Shift+Enter');
		await expect(cm).toHaveValue('draft\n');
		await page.waitForTimeout(800);
		expect(await page.locator('.kzc-msg').count()).toBe(before);
	});
});
