// @ts-check
/**
 * UX benchmark pass — functional proof for the new interaction surfaces
 * (UX-01 pin, UX-02 kebab, UX-05/06 separators+search, UX-10 org pill,
 * UX-11 intake tabs + onboarding card). Every control is *executed*
 * (click → API → observable result), not just screenshotted.
 *
 * Fixture: one throwaway org + conversation + messages keyed by run tag,
 * seeded and removed via the dev DB. KZC_DB_PASSWORD overrides the
 * default dev password when the box diverges from nextcloud_password.
 */
const { test, expect } = require('@playwright/test');
const path = require('path');
const { spawnSync } = require('child_process');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const COMPOSE_ROOT = path.resolve(__dirname, '../..');
const authed = hasCreds();
const TAG = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const REF = 'UXB-E2E-' + TAG;
const ORG_NAME = 'UXB Mandat ' + TAG;
const NEEDLE = 'pinsearchneedle' + TAG;
let orgId = 0;
let convId = 0;
let taskId = 0;

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'),
		'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	return (r.stdout || '').trim();
}

async function openConv(page) {
	await page.goto(`${APP}/?view=inbox`, { waitUntil: 'domcontentloaded' });
	const row = page.locator('#kzc-body .kzc-list .kzc-row', { hasText: ORG_NAME });
	await row.waitFor({ state: 'visible', timeout: 15000 });
	await row.click();
	await page.locator('#kzc-msgs .kzc-msg').first().waitFor({ state: 'attached', timeout: 15000 });
}

test.describe('ux benchmark pass', () => {
	test.beforeAll(() => {
		db(`DELETE FROM oc_kzc_message WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}'));
DELETE FROM oc_kzc_read WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}'));
DELETE FROM oc_kzc_conv WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}');
DELETE FROM oc_kzc_task WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}');
DELETE FROM oc_kzc_org WHERE ref='${REF}';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('${ORG_NAME}','${REF}','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_conv (org_id,state,last_message_at,created_at) SELECT id,'open',NOW(),NOW() FROM oc_kzc_org WHERE ref='${REF}';`);
		orgId = parseInt(db(`SELECT id FROM oc_kzc_org WHERE ref='${REF}'`), 10);
		convId = parseInt(db(`SELECT id FROM oc_kzc_conv WHERE org_id=${orgId}`), 10);
		test.skip(!(orgId > 0 && convId > 0), 'seed failed (db)');
		db(`INSERT INTO oc_kzc_message (conv_id,author,author_kind,body,created_at) VALUES
(${convId},'uxb@t.invalid','client','erste nachricht ${NEEDLE}',NOW()),
(${convId},'uxb@t.invalid','client','zweite nachricht bitte prüfen',NOW()),
(${convId},'staff','staff','antwort vom büro',NOW());
INSERT INTO oc_kzc_task (org_id,title,status,priority,created_by,created_at,updated_at) SELECT id,'Bordaufgabe ${TAG}','new','normal','system:test',NOW(),NOW() FROM oc_kzc_org WHERE ref='${REF}';`);
		taskId = parseInt(db(`SELECT id FROM oc_kzc_task WHERE org_id=${orgId}`), 10);
	});

	test.afterAll(() => {
		if (convId > 0) {
			db(`DELETE FROM oc_kzc_message WHERE conv_id=${convId};
DELETE FROM oc_kzc_read WHERE conv_id=${convId};
DELETE FROM oc_kzc_conv WHERE id=${convId};`);
		}
		if (orgId > 0) {
			db(`DELETE FROM oc_kzc_tcheck WHERE task_id IN (SELECT id FROM oc_kzc_task WHERE org_id=${orgId});
DELETE FROM oc_kzc_task WHERE org_id=${orgId};
DELETE FROM oc_kzc_org WHERE id=${orgId};`);
		}
	});

	test('intake: three section chips, legacy deep-link lands on the tab', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		// canonical: chips render and switch the embedded tab
		await page.goto(`${APP}/?view=intake`, { waitUntil: 'domcontentloaded' });
		const chips = page.locator('.kzc-quick-filters .kzc-filter');
		await expect(chips).toHaveCount(3);
		await chips.nth(1).click();
		await expect(page).toHaveURL(/view=intake&tab=holds/);
		// legacy deep-link: ?view=holds must land inside intake AND select the
		// mail-review tab — not just the default requests tab
		await page.goto(`${APP}/?view=holds`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-quick-filters .kzc-filter').first().waitFor({ state: 'visible', timeout: 15000 });
		await expect(page).toHaveURL(/view=intake&tab=holds/);
		await expect(page.locator('.kzc-quick-filters .kzc-filter[aria-pressed="true"]')).toHaveText(/Mail review|Mail-Review/i);
	});

	test('chat: kebab pin toggles the banner and the pinned list', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await openConv(page);
		const msg = page.locator('#kzc-msgs .kzc-msg').first();
		// kebab reveals on hover (pointer:fine); keyboard users get it via Tab
		await msg.hover();
		await msg.locator('.kzc-kebab').click();
		await msg.locator('.kzc-kebab-menu__item', { hasText: /pin|anpinn/i }).click();
		await page.locator('#kzc-pinbanner .kzc-pinbanner').waitFor({ state: 'visible', timeout: 15000 });
		// banner opens the pinned list dialog
		await page.locator('#kzc-pinbanner .kzc-pinbanner').click();
		const dlg = page.locator('dialog[open]');
		await dlg.waitFor({ state: 'visible', timeout: 5000 });
		await dlg.locator('.kzc-dialog__close').click();
		await dlg.waitFor({ state: 'detached', timeout: 5000 });
		// unpin through the same kebab — banner must disappear (idempotent flag, not a dup row)
		const pinnedMsg = page.locator('#kzc-msgs .kzc-msg').first();
		await pinnedMsg.hover();
		await pinnedMsg.locator('.kzc-kebab').click();
		await pinnedMsg.locator('.kzc-kebab-menu__item', { hasText: /unpin|lös/i }).click();
		await expect(page.locator('#kzc-pinbanner .kzc-pinbanner')).toHaveCount(0);
	});

	test('chat: in-conversation search finds a hit and jumps to it', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await openConv(page);
		await page.locator('#kzc-msgq').fill(NEEDLE);
		await page.locator('#kzc-msgsearch button').last().click();
		const hit = page.locator('#kzc-msgs .kzc-hit').first();
		await hit.waitFor({ state: 'visible', timeout: 15000 });
		await expect(hit).toContainText(NEEDLE.slice(0, 12));
		await hit.click();
		// jump lands in a windowed view: ↓latest pill offers the way back to the tail
		await page.locator('#kzc-latest').waitFor({ state: 'visible', timeout: 15000 });
	});

	test('board: client filter narrows the columns (pills ≤20 orgs, combobox beyond)', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=board`, { waitUntil: 'domcontentloaded' });
		// the org control arrives with the roster fetch — wait for the group first
		await page.locator('.kzc-quick-filters').last().waitFor({ state: 'visible', timeout: 15000 });
		const pill = page.locator('.kzc-quick-filters .kzc-filter', { hasText: ORG_NAME });
		const pick = page.locator('#kzc-board-orgpick');
		if (await pick.count()) {
			// >20-org roster → §3.6 combobox variant (dev DB ships 52 orgs)
			await pick.fill(ORG_NAME.slice(0, 14));
			const opt = page.locator('#kzc-board-orgpick-results .kzc-picker__result', { hasText: ORG_NAME });
			await opt.waitFor({ state: 'visible', timeout: 15000 });
			await opt.click();
		} else {
			await pill.waitFor({ state: 'visible', timeout: 15000 });
			await pill.click();
		}
		// filtered board shows only the seeded task — other orgs' cards are gone
		await page.locator('.kzc-board').waitFor({ state: 'visible', timeout: 15000 });
		await expect(page.locator('.kzc-board .kzc-card2')).toHaveCount(1);
		await expect(page.locator('.kzc-board .kzc-card2').first()).toContainText(TAG);
	});

	test('org detail: onboarding card lists the four setup gates', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await page.goto(`${APP}/?view=orgs`, { waitUntil: 'domcontentloaded' });
		// the client list is page-capped server-side — a seeded org past the
		// cap only surfaces through the view's own server search
		await page.locator('#kzc-q').fill(ORG_NAME);
		const row = page.locator('#kzc-orglist .kzc-row, #kzc-body .kzc-row', { hasText: ORG_NAME }).first();
		await row.waitFor({ state: 'visible', timeout: 15000 });
		await row.click();
		// the card heads the detail: portal access live (seeded app_on=1 → done),
		// intake/upload-link/contacts rows pending with their action buttons
		const obc = page.locator('.kzc-card, .kzc-panel', { hasText: /Onboarding/ }).first();
		await obc.waitFor({ state: 'visible', timeout: 15000 });
		await expect(obc.locator('.kzc-badge')).toHaveCount(4);
		await expect(obc).toContainText(/Onboarding/);
	});
});
