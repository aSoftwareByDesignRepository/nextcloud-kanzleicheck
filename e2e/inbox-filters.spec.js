// @ts-check
/**
 * Inbox rework contract — recipe-B pill filters (Open/Archived/All +
 * All clients/Mine), archived conv read-only notice, New-message picker,
 * filter-aware empty states. Every control is *executed*, not screenshotted.
 *
 * Fixture: two throwaway orgs — one open conv, one archived conv — seeded and
 * removed via the dev DB. KZC_DB_PASSWORD overrides the dev default.
 */
const { test, expect } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');
const path = require('path');
const { spawnSync } = require('child_process');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const COMPOSE_ROOT = path.resolve(__dirname, '../..');
const authed = hasCreds();
const TAG = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const REF = 'INB-E2E-' + TAG;
const ORG_OPEN = 'InbOpen Mandat ' + TAG;
const ORG_ARCH = 'InbArch Mandat ' + TAG;
let openId = 0;
let archId = 0;
let archConvId = 0;

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'),
		'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	if (r.error || r.status !== 0) throw new Error('Inbox test database setup failed; check Docker and KZC_DB_PASSWORD.');
	return (r.stdout || '').trim();
}

test.describe('inbox filters + new message', () => {
	test.beforeAll(() => {
		db(`DELETE FROM oc_kzc_message WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref LIKE '${REF}%'));
DELETE FROM oc_kzc_read WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref LIKE '${REF}%'));
DELETE FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref LIKE '${REF}%');
DELETE FROM oc_kzc_org WHERE ref LIKE '${REF}%';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES
('${ORG_OPEN}','${REF}-o','company','active',1,'system:test',NOW(),NOW()),
('${ORG_ARCH}','${REF}-a','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_conv (org_id,state,last_message_at,created_at) SELECT id,'open',NOW(),NOW() FROM oc_kzc_org WHERE ref='${REF}-o';
INSERT INTO oc_kzc_conv (org_id,state,last_message_at,created_at) SELECT id,'archived',NOW(),NOW() FROM oc_kzc_org WHERE ref='${REF}-a';`);
		openId = parseInt(db(`SELECT id FROM oc_kzc_org WHERE ref='${REF}-o'`), 10);
		archId = parseInt(db(`SELECT id FROM oc_kzc_org WHERE ref='${REF}-a'`), 10);
		archConvId = parseInt(db(`SELECT id FROM oc_kzc_conv WHERE org_id=${archId}`), 10);
		expect(openId > 0 && archId > 0 && archConvId > 0, 'inbox fixtures must exist').toBe(true);
		db(`INSERT INTO oc_kzc_message (conv_id,author,author_kind,body,created_at) VALUES
(${archConvId},'inb@t.invalid','client','archivierte nachricht ${REF}',NOW());`);
	});
	test.afterAll(() => {
		db(`DELETE FROM oc_kzc_message WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref LIKE '${REF}%'));
DELETE FROM oc_kzc_read WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref LIKE '${REF}%'));
DELETE FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref LIKE '${REF}%');
DELETE FROM oc_kzc_org WHERE ref LIKE '${REF}%';`);
	});

	test('pill groups render with radiogroup semantics and Open is default', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		const bars = page.locator('.kzc-quick-filters .kzc-filter-bar[role="radiogroup"]');
		await expect(bars).toHaveCount(2);
		// recipe B: label element exists and is wired via aria-labelledby
		await expect(page.locator('.kzc-quick-filters__label').first()).toBeVisible();
		const pressed = page.locator('.kzc-quick-filters .kzc-filter[aria-pressed="true"]');
		await expect(pressed).toHaveCount(2);
		await expect(pressed.first()).toHaveText(/Open|Offen/);
		// roving tabindex: exactly one tabbable pill per group (WAI-ARIA)
		const tabbable = await page.locator('.kzc-quick-filters .kzc-filter:not([tabindex="-1"])').count();
		expect(tabbable).toBe(2);
	});

	test('open convs show by default; Archived pill reveals archived rows', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		const openRow = page.locator('#kzc-body .kzc-list .kzc-row', { hasText: ORG_OPEN });
		const archRow = page.locator('#kzc-body .kzc-list .kzc-row', { hasText: ORG_ARCH });
		await openRow.waitFor({ state: 'visible', timeout: 15000 });
		await expect(archRow).toHaveCount(0);
		// flip to Archived — open row leaves, archived row arrives with its badge
		await page.locator('.kzc-filter-bar .kzc-filter', { hasText: /Archived|Archiviert/ }).click();
		await archRow.waitFor({ state: 'visible', timeout: 15000 });
		await expect(openRow).toHaveCount(0);
		await expect(archRow.locator('.kzc-badge', { hasText: /Archived|Archiviert/ })).toBeVisible();
		// All shows both
		await page.locator('.kzc-filter-bar .kzc-filter', { hasText: /^All$|^Alle$/ }).click();
		await expect(openRow).toBeVisible({ timeout: 15000 });
		await expect(archRow).toBeVisible();
	});

	test('archived conversation: composer is replaced by an in-place read-only notice', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-filter-bar .kzc-filter', { hasText: /Archived|Archiviert/ }).click();
		const row = page.locator('#kzc-body .kzc-list .kzc-row', { hasText: ORG_ARCH });
		await row.waitFor({ state: 'visible', timeout: 15000 });
		await row.click();
		const notice = page.locator('.kzc-conv-archived');
		await notice.waitFor({ state: 'visible', timeout: 15000 });
		await expect(notice).toContainText(/archived|archiviert/i);
		await expect(page.locator('#kzc-cm')).toHaveCount(0);
		// history still paints read-only
		await expect(page.locator('#kzc-msgs .kzc-msg')).toHaveCount(1);
	});

	test('New message dialog: pick a client and the chat opens writable', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-quick-filters .kzc-filter').first().waitFor({ state: 'visible', timeout: 15000 });
		await page.getByRole('button', { name: /New message|Neue Nachricht/ }).click();
		const dlg = page.locator('dialog.kzc-dialog[open]');
		await dlg.waitFor({ state: 'visible', timeout: 10000 });
		// search narrows the client list to our fixture
		await dlg.locator('#kzc-pickq').fill(REF + '-o');
		const pickRow = dlg.locator('.kzc-list .kzc-row', { hasText: ORG_OPEN });
		await pickRow.waitFor({ state: 'visible', timeout: 15000 });
		await pickRow.click();
		// lands in the chat with a live composer
		await page.locator('#kzc-cm').waitFor({ state: 'visible', timeout: 15000 });
		await expect(page.locator('#kzc-page-title')).toContainText(ORG_OPEN);
		// end-to-end: type + Enter sends, message paints
		await page.locator('#kzc-cm').fill('erste nachricht vom büro');
		await page.locator('#kzc-cm').press('Enter');
		await page.locator('#kzc-msgs .kzc-msg', { hasText: 'erste nachricht vom büro' }).waitFor({ state: 'visible', timeout: 15000 });
		for (const theme of ['light', 'dark', 'hc']) {
			await page.emulateMedia(theme === 'hc' ? { colorScheme: 'light', forcedColors: 'active' } : { colorScheme: theme, forcedColors: 'none' });
			const audit = await new AxeBuilder({ page }).include('#kzc-body').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
			expect(audit.violations, `writable conversation in ${theme}`).toEqual([]);
		}
	});

	test('empty search offers clear filters and keeps only one New message action', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-inbox-q').waitFor({ state: 'visible', timeout: 15000 });
		await page.locator('#kzc-inbox-q').fill('zzz-no-such-client-zzz');
		const cta = page.locator('.kzc-empty-state__cta');
		await cta.waitFor({ state: 'visible', timeout: 15000 });
		await expect(cta).toHaveText(/Clear filters|Filter zurücksetzen/);
		await expect(page.getByRole('button', { name: /New message|Neue Nachricht/ })).toHaveCount(1);
		await cta.click();
		await expect(page.locator('#kzc-inbox-q')).toHaveValue('');
		await expect(page.locator('#kzc-body .kzc-row', { hasText: ORG_OPEN })).toBeVisible();
	});

	test('inbox and client picker recover from failed loads without losing the search', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		let failing = true;
		await page.route('**/api/portal/inbox?*', route => failing ? route.fulfill({ json: { success: false } }) : route.continue());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		const retry = page.getByRole('button', { name: /try again|erneut versuchen/i });
		await expect(retry).toBeVisible();
		failing = false;
		await retry.click();
		await expect(page.locator('#kzc-body .kzc-row', { hasText: ORG_OPEN })).toBeVisible();
		await page.getByRole('button', { name: /New message|Neue Nachricht/ }).click();
		const dlg = page.locator('dialog.kzc-dialog[open]');
		await expect(dlg.locator('.kzc-row').first()).toBeVisible();
		let pickerFailing = true;
		await page.route('**/api/portal/orgs?*', route => pickerFailing ? route.fulfill({ json: { success: false } }) : route.continue());
		await dlg.locator('#kzc-pickq').fill(REF + '-o');
		await expect(dlg.getByRole('button', { name: /try again|erneut versuchen/i })).toBeVisible();
		pickerFailing = false;
		await dlg.getByRole('button', { name: /try again|erneut versuchen/i }).click();
		await expect(dlg.locator('#kzc-pickq')).toHaveValue(REF + '-o');
		await expect(dlg.locator('.kzc-row', { hasText: ORG_OPEN })).toBeVisible();
	});

	test('pending sends cannot duplicate a draft and failed sends preserve it for retry', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox&org=${openId}`, { waitUntil: 'domcontentloaded' });
		const input = page.locator('#kzc-cm');
		await expect(input).toBeVisible();
		let requests = 0;
		let release;
		const pending = new Promise(resolve => { release = resolve; });
		await page.route(`**/api/portal/orgs/${openId}/messages`, async route => {
			if (route.request().method() !== 'POST') return route.continue();
			requests++;
			await pending;
			await route.fulfill({ json: { success: false, message: 'Test connection interrupted' } });
		});
		await input.fill('Keep this draft');
		await input.evaluate(ta => { ta.form.requestSubmit(); ta.form.requestSubmit(); });
		await expect(page.locator('#kzc-cf [aria-busy="true"]')).toHaveCount(1);
		release();
		await expect(page.locator('#kzc-cf button.kzc-btn--primary')).toBeEnabled();
		expect(requests).toBe(1);
		await expect(input).toHaveValue('Keep this draft');
		await input.press('Enter');
		await expect.poll(() => requests).toBe(2);
		await expect(input).toHaveValue('Keep this draft');
	});

	test('Enter during a new client search cannot select a stale result', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		await page.getByRole('button', { name: /New message|Neue Nachricht/ }).click();
		const dlg = page.locator('dialog.kzc-dialog[open]');
		await dlg.locator('#kzc-pickq').fill(REF + '-o');
		await expect(dlg.locator('.kzc-row', { hasText: ORG_OPEN })).toBeVisible();
		await dlg.locator('#kzc-pickq').evaluate(input => {
			input.value = 'no-such-client';
			input.dispatchEvent(new Event('input', { bubbles: true }));
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
		});
		await expect(dlg).toBeVisible();
		await expect(dlg.locator('.kzc-row')).toHaveCount(0);
		await expect(page.locator('#kzc-cm')).toHaveCount(0);
	});

	test('client picker keeps readable touch-sized rows at desktop and phone widths', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		for (const width of [1280, 320]) {
			await page.setViewportSize({ width, height: 900 });
			await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
			await page.getByRole('button', { name: /New message|Neue Nachricht/ }).click();
			const dlg = page.locator('dialog.kzc-dialog[open]');
			await expect(dlg).toHaveAccessibleName(/New message|Neue Nachricht/);
			const row = dlg.locator('.kzc-row').first();
			await expect(row).toBeVisible();
			const size = await row.boundingBox();
			expect(size.height, `picker row at ${width}px`).toBeGreaterThanOrEqual(44);
			const bounds = await dlg.boundingBox();
			expect(bounds.x).toBeGreaterThanOrEqual(0);
			expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
			await page.keyboard.press('Escape');
			await expect(dlg).toHaveCount(0);
			await expect(page.getByRole('button', { name: /New message|Neue Nachricht/ })).toBeFocused();
		}
	});

	test('keyboard: Arrow keys move across the pill group', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
		const openPill = page.locator('.kzc-filter-bar .kzc-filter', { hasText: /^Open$|^Offen$/ });
		await openPill.waitFor({ state: 'visible', timeout: 15000 });
		await openPill.focus();
		await page.keyboard.press('ArrowRight');
		await expect(page.locator('.kzc-filter-bar .kzc-filter', { hasText: /Archived|Archiviert/ })).toBeFocused();
	});
});
