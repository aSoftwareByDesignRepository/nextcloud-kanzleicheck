// @ts-check
/**
 * Staff conversation uses the guest column: one-line field in a 12px pill,
 * circular send, search collapsed until opened, composer docked to the
 * viewport. Enter sends, Shift+Enter adds a newline.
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

	test('the field is a 12px pill, search stays closed, and the composer stays on screen', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox&org=${orgId}`, { waitUntil: 'domcontentloaded' });
		const cf = page.locator('#kzc-cf');
		const cm = page.locator('#kzc-cm');
		const btn = cf.locator('button.kzc-btn--primary'); // send: toolbar/attach buttons live in the same form
		await cm.waitFor({ state: 'visible', timeout: 15000 });

		await expect(cm).toHaveJSProperty('tagName', 'TEXTAREA');
		await expect(cm).toHaveAttribute('rows', '1');
		await expect(page.locator('#kzc-page-actions').getByRole('button', { name: 'All messages' })).toBeVisible();
		await expect(page.locator('#kzc-page-title')).toHaveText(/Chat - Composer Mandat/);
		await expect(page.locator('.kzc-staffchat .kzc-chathead__title')).toHaveCount(0);
		await expect(page.locator('#kzc-download')).toHaveAttribute('href', /\/orgs\/\d+\/transcript$/);
		const sameTools = await Promise.all([
			page.locator('#kzc-download').boundingBox(),
			page.locator('#kzc-search-toggle').boundingBox(),
			page.locator('#kzc-page-actions').getByRole('button', { name: 'All messages' }).boundingBox(),
		]).then(([a, b, c]) => !!(a && b && c && a.y < c.y + c.height && c.y < a.y + a.height && b.y < c.y + c.height && c.y < b.y + b.height));
		expect(sameTools).toBe(true);
		expect(await cm.evaluate((el) => getComputedStyle(el).resize)).toBe('none');
		await expect(page.locator('#kzc-msgsearch')).toBeHidden();
		await page.locator('#kzc-search-toggle').click();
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
		const pill = page.locator('.kzc-fieldpill');
		const [cmBox, cfBox, btnBox, pillBox] = await Promise.all([cm.boundingBox(), cf.boundingBox(), btn.boundingBox(), pill.boundingBox()]);
		if (!cmBox || !cfBox || !btnBox || !pillBox) throw new Error('composer box missing');
		expect(cmBox.height).toBeGreaterThanOrEqual(48);
		expect(cmBox.height).toBeLessThan(80);
		expect(pillBox.x - cfBox.x).toBeLessThanOrEqual(8);
		expect(cfBox.x + cfBox.width - (btnBox.x + btnBox.width)).toBeLessThan(16);
		const radius = await pill.evaluate((el) => parseFloat(getComputedStyle(el).borderRadius));
		const bubble = await page.locator('#kzc-msgs .kzc-msg').first().evaluate((el) => parseFloat(getComputedStyle(el).borderRadius));
		expect(Math.abs(radius - bubble)).toBeLessThanOrEqual(1);
		const sendRadius = await btn.evaluate((el) => parseFloat(getComputedStyle(el).borderRadius));
		expect(sendRadius).toBeGreaterThanOrEqual(20);

		await cm.fill(['l1', 'l2', 'l3', 'l4', 'l5', 'l6', 'l7', 'l8'].join('\n'));
		expect(await cm.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
	});

	test('Enter sends, Shift+Enter adds a newline without sending', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox&org=${orgId}`, { waitUntil: 'domcontentloaded' });
		const cm = page.locator('#kzc-cm');
		await cm.waitFor({ state: 'visible', timeout: 15000 });
		const title = page.locator('#kzc-page-title');
		await expect(title).toBeVisible();
		await expect(title).toHaveText(/^Chat - /);
		const back = page.locator('#kzc-page-actions .kzc-btn');
		const sameRow = await Promise.all([title.boundingBox(), back.boundingBox()]).then(([a, b]) => {
			if (!a || !b) return false;
			return a.y < b.y + b.height && b.y < a.y + a.height;
		});
		expect(sameRow).toBe(true);
		await expect(page.locator('.kzc-fmt [data-fmt="link"]')).toHaveCount(0);
		await cm.focus();
		const focus = await cm.evaluate((el) => {
			const field = getComputedStyle(el);
			const pill = getComputedStyle(el.closest('.kzc-fieldpill'));
			const probe = document.createElement('div');
			probe.style.color = 'var(--color-primary-element)';
			document.body.appendChild(probe);
			const primary = getComputedStyle(probe).color;
			probe.remove();
			return {
				outline: field.outlineStyle,
				shadow: field.boxShadow,
				fieldBorder: field.borderTopWidth,
				pill: pill.borderTopColor,
				pillWidth: pill.borderTopWidth,
				primary,
			};
		});
		expect(focus.outline).toBe('none');
		expect(focus.shadow).toBe('none');
		expect(focus.fieldBorder).toBe('0px');
		expect(parseFloat(focus.pillWidth)).toBeGreaterThan(0);
		expect(focus.pill).toBe(focus.primary);

		await cm.fill('zeile eins\nzeile zwei');
		await cm.press('Enter');
		await page.locator('.kzc-msg', { hasText: 'zeile eins' }).waitFor({ state: 'visible', timeout: 15000 });
		await expect(cm).toHaveValue('');

		const before = await page.locator('.kzc-msg').count();
		let posted = 0;
		const onRequest = (req) => {
			if (req.method() === 'POST' && /\/messages(?:\?|$)/.test(req.url())) posted += 1;
		};
		page.on('request', onRequest);
		await cm.fill('draft');
		await cm.press('Shift+Enter');
		await expect(cm).toHaveValue('draft\n');
		await expect.poll(() => posted, { timeout: 1000 }).toBe(0);
		page.off('request', onRequest);
		expect(await page.locator('.kzc-msg').count()).toBe(before);
	});

	test('the page crumb is gone and Menu stays on a narrow screen', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-page-title').waitFor({ state: 'visible', timeout: 15000 });
		await expect(page.locator('.kzc-breadcrumb')).toBeHidden();
		await expect(page.locator('.kzc-page-header__top')).toBeHidden();
		await page.setViewportSize({ width: 390, height: 800 });
		await expect(page.locator('.kzc-breadcrumb')).toBeHidden();
		await expect(page.locator('#kzc-nav-toggle')).toBeVisible();
		await expect(page.locator('#kzc-page-title')).toBeVisible();
	});
});
