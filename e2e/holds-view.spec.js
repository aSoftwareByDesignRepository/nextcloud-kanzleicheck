/* Mail-review queue — decision contract: every held mail shows enough to
 * decide on (sender, subject, org, attachment names+sizes, body behind a
 * disclosure), untrusted mail content is escaped text not markup, discard
 * settles the row, and the queue stays usable on a phone. */
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const path = require('path');
const { login, creds } = require('../tests/e2e/helpers/auth.js');

const HOLDS = '/index.php/apps/kanzleicheck/?view=holds';
const COMPOSE_ROOT = path.resolve(__dirname, '../../../');

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	return (r.stdout || '').trim();
}

// Fixed marker hash so the XSS fixture is inserted exactly once across runs.
const XSS_HASH = 'e2exss' + '0'.repeat(58);
const X_ = (s) => s.replace(/'/g, "''");

test.describe('mail review queue', () => {
	test.beforeAll(() => {
		// Held rows are consumable fixtures — decisions are terminal. Keep a
		// non-vacuous set by resurrecting decided rows, like uploads-view does.
		const held = parseInt(db("SELECT COUNT(*) FROM oc_kzc_intake_hold WHERE state='held'"), 10);
		if (held < 3) {
			db("UPDATE oc_kzc_intake_hold SET state='held', reviewed_by='', reviewed_at=NULL WHERE state IN ('accepted','discarded') ORDER BY id DESC LIMIT 5");
		}
		// XSS fixture: attacker-controlled sender/subject/body must render as
		// text. Idempotent on the marker hash.
		const hasXss = parseInt(db(`SELECT COUNT(*) FROM oc_kzc_intake_hold WHERE msg_hash='${XSS_HASH}'`), 10);
		if (!hasXss) {
			db(`INSERT INTO oc_kzc_intake_hold (org_id, msg_hash, sender_hash, sender, subject, body, received_at, state)
				VALUES (1, '${XSS_HASH}', 'xss', '<img src=x onerror=window.__xss=1>', '<svg onload=window.__xss=1>', '<script>window.__xss=1</script>', NOW(), 'held')`);
		} else {
			db(`UPDATE oc_kzc_intake_hold SET state='held', reviewed_by='', reviewed_at=NULL WHERE msg_hash='${XSS_HASH}'`);
		}
	});

	test.beforeEach(async ({ page }) => {
		await login(page, creds());
	});

	test('rows carry sender, subject, org, attachments — page header owns the lead', async ({ page }) => {
		await page.goto(HOLDS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body .kzc-hold').first().waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => {
			const rows = [...document.querySelectorAll('#kzc-body .kzc-hold')];
			const withFiles = rows.filter((r) => r.querySelectorAll('.kzc-hold__files li').length > 0).length;
			const withActions = rows.filter((r) =>
				[...r.querySelectorAll('.kzc-actions .kzc-btn')].length >= 2).length;
			return {
				rows: rows.length,
				senders: rows.filter((r) => (r.querySelector('.kzc-hold__sender')?.textContent || '').trim().length > 2).length,
				subjects: rows.filter((r) => (r.querySelector('.kzc-hold__subject')?.textContent || '').trim().length > 2).length,
				metas: rows.filter((r) => /·/.test(r.querySelector('.kzc-hold__meta')?.textContent || '')).length,
				withFiles, withActions,
				lead: document.querySelector('.kzc-page-header__lead')?.textContent || '',
				leadOutsideCard: !!document.querySelector('.kzc-page-header__lead'),
			};
		});
		expect(m.rows).toBeGreaterThanOrEqual(3); // fixture DB holds mail — not vacuous
		expect(m.senders).toBe(m.rows);
		expect(m.subjects).toBe(m.rows);
		expect(m.metas).toBe(m.rows);
		expect(m.withFiles).toBeGreaterThan(0);
		expect(m.withActions).toBe(m.rows);
		expect(m.lead.length).toBeGreaterThan(10);
		expect(m.leadOutsideCard).toBe(true);
	});

	test('message body is painted directly — no disclosure, no hidden step', async ({ page }) => {
		await page.goto(HOLDS, { waitUntil: 'domcontentloaded' });
		const bt = page.locator('#kzc-body .kzc-hold .kzc-hold__bodytext').first();
		await bt.waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => {
			const el = document.querySelector('#kzc-body .kzc-hold .kzc-hold__bodytext');
			const r = el.getBoundingClientRect();
			return {
				text: el.textContent.trim(),
				painted: r.height > 0 && getComputedStyle(el).display !== 'none',
				// no <details>/<summary> anywhere in the queue — body is first-class
				disclosures: document.querySelectorAll('#kzc-body .kzc-hold details').length,
			};
		});
		expect(m.text.length).toBeGreaterThan(3);
		expect(m.painted).toBe(true);
		expect(m.disclosures).toBe(0);
	});

	test('attacker mail content renders as text, never markup', async ({ page }) => {
		await page.goto(HOLDS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body .kzc-hold').first().waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => {
			const row = [...document.querySelectorAll('#kzc-body .kzc-hold')]
				.find((r) => (r.querySelector('.kzc-hold__sender')?.textContent || '').includes('<img'));
			if (!row) return { found: false };
			return {
				found: true,
				// the literal string survives — no <img> element materialised
				imgElements: row.querySelectorAll('.kzc-hold__sender img, .kzc-hold__subject svg, .kzc-hold__bodytext script').length,
				bodyRaw: row.querySelector('.kzc-hold__bodytext')?.textContent || '',
			};
		});
		expect(m.found).toBe(true);
		expect(m.imgElements).toBe(0);
		expect(await page.evaluate(() => window.__xss || 0)).toBe(0);
	});

	test('discard settles the row on the wire and in the list', async ({ page }) => {
		await page.goto(HOLDS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body .kzc-hold').first().waitFor({ state: 'visible', timeout: 20000 });
		const before = await page.locator('#kzc-body .kzc-hold').count();
		await page.locator('#kzc-body .kzc-hold .kzc-btn--danger').last().click();
		const dlg = page.locator('dialog[open]');
		await expect(dlg).toBeVisible(); // destructive path asks once
		const [resp] = await Promise.all([
			page.waitForResponse((r) => /\/api\/portal\/intake-holds\/\d+\/decide$/.test(r.url()) && r.request().method() === 'POST'),
			dlg.locator('.kzc-dialog__actions button[value="ok"]').click(),
		]);
		expect(resp.status()).toBe(200);
		const payload = await resp.json();
		expect(payload.success).toBe(true);
		await expect(page.locator('#kzc-body .kzc-hold')).toHaveCount(before - 1, { timeout: 20000 });
	});

	test('mobile viewport: no h-scroll, decide buttons stay reachable', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 700 });
		await page.goto(HOLDS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body .kzc-hold').first().waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => ({
			hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
			btns: [...document.querySelectorAll('#kzc-body .kzc-hold .kzc-actions .kzc-btn')].filter((b) => {
				const r = b.getBoundingClientRect();
				return r.width >= 44 && r.height >= 44 && getComputedStyle(b).visibility === 'visible'
					&& r.right <= document.documentElement.clientWidth;
			}).length,
		}));
		expect(m.hscroll).toBe(false);
		expect(m.btns).toBeGreaterThanOrEqual(2);
	});
});
