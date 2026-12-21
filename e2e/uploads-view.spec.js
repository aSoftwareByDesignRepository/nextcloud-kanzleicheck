/* Uploads queue — triage contract: lifecycle tabs (new / in progress / done),
 * row actions are always reachable (no hover-discovery, no h-scroll hunt),
 * the file name is the download link, publish goes through a confirm dialog,
 * unbreakable file names wrap inside their cell, and mobile card mode keeps
 * the same controls. */
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const path = require('path');
const { login, creds } = require('../tests/e2e/helpers/auth.js');

const UPLOADS = '/index.php/apps/kanzleicheck/?view=uploads';
const COMPOSE_ROOT = path.resolve(__dirname, '../../../');

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	return (r.stdout || '').trim();
}

test.describe('uploads queue', () => {
	test.beforeAll(() => {
		// Ensure the open set is non-vacuous: transitions are forward-only and
		// abgelegt is terminal, so consumed fixtures can only be restored at
		// the DB layer. Resurrect the newest abgelegt rows into a neu+eingesehen
		// mix — the older abgelegt rows stay untouched for the archive tab.
		const open = parseInt(db("SELECT COUNT(*) FROM oc_kzc_upload WHERE state IN ('neu','eingesehen')"), 10);
		if (open < 2) {
			db("UPDATE oc_kzc_upload SET state='neu', reviewed_by=NULL, reviewed_at=NULL WHERE state='abgelegt' ORDER BY id DESC LIMIT 2");
			db("UPDATE oc_kzc_upload SET state='eingesehen', reviewed_by='kzc_atlas_e2e', reviewed_at=NOW() WHERE state='neu' ORDER BY id DESC LIMIT 1");
		}
		const done = parseInt(db("SELECT COUNT(*) FROM oc_kzc_upload WHERE state='abgelegt'"), 10);
		if (done < 1) {
			db("UPDATE oc_kzc_upload SET state='abgelegt', reviewed_by='kzc_atlas_e2e', reviewed_at=NOW() WHERE state IN ('neu','eingesehen') ORDER BY id DESC LIMIT 1");
		}
	});

	test.beforeEach(async ({ page }) => {
		await login(page, creds());
	});

	test('lifecycle tabs: two pills, open refetches neu+eingesehen on the wire', async ({ page }) => {
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await expect(page).toHaveURL(/view=intake&tab=files/);
		await expect(page.locator('#app-navigation .kzc-nav__link[href*="view=uploads"]')).toHaveCount(0);
		await expect(page.locator('#app-navigation .kzc-nav__link[href*="view=intake"]')).toHaveAttribute('aria-current', 'page');
		const sections = page.locator('.kzc-filter-bar[aria-labelledby="kzc-intake-sec"] .kzc-filter');
		await expect(sections).toHaveCount(4);
		await expect(sections.nth(0)).toHaveAttribute('data-value', 'files');
		await expect(sections.nth(0)).toHaveAttribute('aria-pressed', 'true');
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		const pills = page.locator('.kzc-filter-bar[aria-labelledby="kzc-uploads-show"] .kzc-filter');
		await expect(pills).toHaveCount(2);
		await expect(pills.nth(0)).toHaveAttribute('aria-pressed', 'true'); // Open preselected
		await expect(pills.nth(0)).toHaveAttribute('data-value', 'open');
		// open tab shows unfinished rows of both states — badges tell them apart
		const states = await page.evaluate(() => [...new Set(
			[...document.querySelectorAll('#kzc-body tbody tr .kzc-badge__label')].map((b) => b.textContent.trim()))]);
		expect(states).toContainEqual(expect.stringMatching(/^(new|In progress)$/));
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/portal/uploads') && r.url().includes('state=abgelegt')),
			pills.nth(1).click(),
		]);
		await page.locator('#kzc-body table tbody tr, #kzc-body .kzc-empty-state').first().waitFor({ state: 'visible', timeout: 20000 });
		await expect(pills.nth(1)).toHaveAttribute('aria-pressed', 'true');
		await sections.nth(1).click();
		await expect(page).toHaveURL(/view=intake&tab=requests/);
		await page.goBack();
		await expect(page).toHaveURL(/view=intake&tab=files/);
		await expect(sections.nth(0)).toHaveAttribute('aria-pressed', 'true');
	});

	test('open tab: actions visible without hover, filename is the download link', async ({ page }) => {
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => {
			const wrap = document.querySelector('.kzc-table-wrap');
			const wr = wrap.getBoundingClientRect();
			const bad = [];
			let checked = 0, links = 0;
			document.querySelectorAll('tbody tr .kzc-table-actions .kzc-btn').forEach((b) => {
				const r = b.getBoundingClientRect();
				const cs = getComputedStyle(b);
				checked++;
				if (cs.opacity !== '1' || cs.visibility !== 'visible' || r.right > wr.right + 1 || r.left < wr.left) {
					bad.push(b.textContent.trim());
				}
			});
			document.querySelectorAll('tbody tr td:first-child a.kzc-upfile').forEach((a) => {
				if (/\/api\/portal\/uploads\/\d+\/file$/.test(a.getAttribute('href'))) links++;
			});
			return {
				checked, bad, links,
				wrapScrolls: wrap.scrollWidth > wrap.clientWidth + 1,
				pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
			};
		});
		expect(m.checked).toBeGreaterThan(0); // fixture DB holds uploads — not a vacuous pass
		expect(m.bad).toEqual([]);
		expect(m.links).toBeGreaterThan(0);
		expect(m.wrapScrolls).toBe(false);
		expect(m.pageScrolls).toBe(false);
	});

	test('done tab is a read-only archive with reviewer + date', async ({ page }) => {
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/portal/uploads') && r.url().includes('state=abgelegt')),
			page.locator('.kzc-filter-bar[aria-labelledby="kzc-uploads-show"] .kzc-filter[data-value="abgelegt"]').click(),
		]);
		await page.locator('#kzc-body .kzc-cell-meta').first().waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => ({
			actionBtns: document.querySelectorAll('#kzc-body tbody tr .kzc-table-actions .kzc-btn').length,
			metaCells: document.querySelectorAll('#kzc-body tbody tr .kzc-cell-meta').length,
			links: document.querySelectorAll('#kzc-body tbody tr td a.kzc-upfile').length,
		}));
		expect(m.metaCells).toBeGreaterThan(0); // fixture DB holds abgelegt rows — not vacuous
		expect(m.actionBtns).toBe(0);
		expect(m.links).toBeGreaterThan(0); // files stay downloadable from the archive
	});

	test('sortable headers: §3.20 button-in-th, aria-sort, both directions reorder', async ({ page }) => {
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		const names = () => page.$$eval('#kzc-body tbody td:first-child a.kzc-upfile', (as) => as.map((a) => a.textContent.trim()));
		// initial state: Received desc (matches the API order)
		const recvTh = page.locator('thead th', { hasText: 'Received' });
		await expect(recvTh).toHaveAttribute('aria-sort', 'descending');
		const fileTh = page.locator('thead th', { hasText: 'File' });
		await expect(fileTh).toHaveAttribute('aria-sort', 'none');
		const fileBtn = fileTh.locator('button.kzc-sort');
		await fileBtn.click();
		await expect(fileTh).toHaveAttribute('aria-sort', 'ascending');
		await expect(recvTh).toHaveAttribute('aria-sort', 'none'); // one active column at a time
		const asc = await names();
		expect(asc).toEqual([...asc].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
		await fileBtn.click();
		await expect(fileTh).toHaveAttribute('aria-sort', 'descending');
		expect(await names()).toEqual([...asc].reverse());
		// keyboard path: focus the Received header button and press Enter
		const recvBtn = recvTh.locator('button.kzc-sort');
		await recvBtn.focus();
		await page.keyboard.press('Enter');
		await expect(recvTh).toHaveAttribute('aria-sort', 'ascending');
	});

	test('share with client asks for confirmation and explains the destination', async ({ page }) => {
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		const labeled = await page.evaluate(() =>
			[...document.querySelectorAll('tbody tr .kzc-table-actions .kzc-btn[aria-label]')].filter((b) => b.title === b.getAttribute('aria-label')).length);
		expect(labeled).toBeGreaterThan(0); // icon-only buttons carry tooltip + aria-label
		await page.locator('tbody tr .kzc-table-actions .kzc-btn[aria-label="Share with client"]').first().click();
		const dlg = page.locator('dialog[open]');
		await expect(dlg).toBeVisible();
		await expect(dlg).toContainText('Dokumente');
		await dlg.locator('.kzc-dialog__actions button[value=""]').click(); // cancel path — dialog closes, no publish fired
		await expect(dlg).not.toBeVisible();
	});

	test('unbreakable file names stay inside their cell', async ({ page }) => {
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		const over = await page.evaluate(() => {
			const out = [];
			document.querySelectorAll('.kzc-table--uploads tbody tr td:first-child').forEach((td) => {
				const r = td.getBoundingClientRect();
				const b = td.querySelector('a.kzc-upfile').getBoundingClientRect();
				if (b.right > r.right + 1) out.push(td.textContent.slice(0, 30));
			});
			return out;
		});
		expect(over).toEqual([]);
	});

	test('mobile card mode keeps actions reachable, no h-scroll', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 700 });
		await page.goto(UPLOADS, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 20000 });
		const m = await page.evaluate(() => ({
			hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
			btnsVisible: [...document.querySelectorAll('tbody tr .kzc-table-actions .kzc-btn')].filter((b) => {
				const r = b.getBoundingClientRect();
				return r.width > 0 && getComputedStyle(b).visibility === 'visible';
			}).length,
		}));
		expect(m.hscroll).toBe(false);
		expect(m.btnsVisible).toBeGreaterThan(0);
	});
});
