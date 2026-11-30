/* Requests view — grouped table contract:
 * every item visible at a glance (no detail expander), client eyebrow above
 * the group title, review actions inline, zero per-request detail fetches,
 * client/state filters hitting the right query params, and the card-mode
 * collapse keeps working at phone width. */
const { test, expect } = require('@playwright/test');
const { login, creds } = require('../tests/e2e/helpers/auth.js');

test.describe('requests grouped table', () => {
	test.beforeEach(async ({ page }) => {
		await login(page, creds());
	});

	test('all items visible without expanding, zero detail fetches', async ({ page }) => {
		const detailCalls = [];
		page.on('request', r => { if (/\/api\/portal\/requests\/\d+/.test(r.url())) detailCalls.push(r.url()); });
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		const table = page.locator('table.kzc-table--reqs');
		await expect(table.or(page.locator('.kzc-empty-state'))).toBeVisible({ timeout: 20000 });
		if (await table.isVisible()) {
			const groups = table.locator('tbody.kzc-req-group');
			const n = await groups.count();
			expect(n).toBeGreaterThan(0);
			for (let i = 0; i < n; i++) {
				await expect(groups.nth(i).locator('.kzc-req-group__org')).not.toBeEmpty();
				await expect(groups.nth(i).locator('.kzc-req-group__head')).toBeVisible();
			}
			expect(await table.locator('tbody.kzc-req-group > tr:not(.kzc-req-group__head)').count()).toBeGreaterThan(0);
			expect(await page.locator('details.kzc-items-detail').count()).toBe(0);
			expect(detailCalls).toEqual([]); // items ship inside the list payload — N+1 gone
		}
	});

	test('client eyebrow sits above the title; close button is secondary + centered', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		const table = page.locator('table.kzc-table--reqs');
		await expect(table).toBeVisible({ timeout: 20000 });
		const m = await page.evaluate(() => {
			const g = document.querySelector('.kzc-req-group');
			const org = g.querySelector('.kzc-req-group__org').getBoundingClientRect();
			const name = g.querySelector('.kzc-req-group__name').getBoundingClientRect();
			const act = g.querySelector('.kzc-req-group__actions');
			const bar = g.querySelector('.kzc-req-group__bar').getBoundingClientRect();
			const btn = act && act.firstElementChild;
			const cls = btn ? btn.className : '';
			// actions column vertically centered across the two-row band:
			const cy = btn ? btn.getBoundingClientRect().top + btn.getBoundingClientRect().height / 2 : null;
			const barCy = bar.top + bar.height / 2;
			return { orgAbove: org.bottom <= name.top + 1, cls, centered: cy === null ? null : Math.abs(cy - barCy) < 24 };
		});
		expect(m.orgAbove).toBe(true);
		if (m.cls) {
			expect(m.cls).toContain('kzc-btn');
			expect(m.cls).not.toContain('kzc-btn--primary');
			expect(m.centered).toBe(true);
		}
	});

	test('client + state filters fire the right query params', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		const seen = [];
		page.on('request', r => { if (/\/api\/portal\/requests(\?|$)/.test(r.url())) seen.push(r.url()); });
		// state filter → ?state=open
		await page.selectOption('#kzc-f-state', 'open');
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		expect(seen.some(u => /[?&]state=open/.test(u))).toBe(true);
		// client filter → ?orgId=<a real org id>
		const firstOrg = await page.evaluate(() => { const s = document.querySelector('#kzc-f-client'); return s && s.options.length > 1 ? s.options[1].value : null; });
		if (firstOrg) {
			await page.selectOption('#kzc-f-client', firstOrg);
			await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
			expect(seen.some(u => new RegExp('[?&]orgId=' + firstOrg + '([&#]|$)').test(u))).toBe(true);
		}
		// mine checkbox → ?mine=1
		await page.check('#kzc-mine');
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		expect(seen.some(u => /[?&]mine=1/.test(u))).toBe(true);
		// values carry the raw enum; labels are real (non-empty) text
		const pairs = await page.evaluate(() => [...document.querySelectorAll('#kzc-f-state option')].map(o => [o.value, o.textContent.trim()]));
		expect(pairs.map(p => p[0])).toEqual(['', 'open', 'complete', 'closed', 'cancelled']);
		expect(pairs.every(p => p[1].length > 0)).toBe(true);
	});

	test('header lead sits under the title, filter stays bare', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		await expect(page.locator('.kzc-page-header__lead')).toHaveText(/schulden|owe you/);
		const fltParent = await page.evaluate(() => document.querySelector('.kzc-quick-filters').parentElement.id);
		expect(fltParent).toBe('kzc-body');
	});

	test('mobile card mode keeps rows readable, no horizontal scroll', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		const table = page.locator('table.kzc-table--reqs');
		await expect(table.or(page.locator('.kzc-empty-state'))).toBeVisible({ timeout: 20000 });
		if (await table.isVisible()) {
			const layout = await page.evaluate(() => {
				const tr = document.querySelector('.kzc-req-group > tr:not(.kzc-req-group__head)');
				const before = document.querySelector('.kzc-table--cards td[data-cell]');
				return {
					trDisplay: tr ? getComputedStyle(tr).display : null,
					labelShown: before ? getComputedStyle(before, '::before').content !== 'none' : null,
					docW: document.documentElement.scrollWidth,
					winW: window.innerWidth,
				};
			});
			expect(layout.trDisplay).toBe('block'); // card collapse active
			expect(layout.labelShown).toBe(true);   // data-cell labels present
			expect(layout.docW).toBeLessThanOrEqual(layout.winW); // no h-scroll
		}
	});
});
