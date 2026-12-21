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

	test('client eyebrow sits above the title; close button is an icon button + centered', async ({ page }) => {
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
			const cls = btn ? [...btn.classList] : [];
			// actions column vertically centered across the two-row band:
			const cy = btn ? btn.getBoundingClientRect().top + btn.getBoundingClientRect().height / 2 : null;
			const barCy = bar.top + bar.height / 2;
			return {
				orgAbove: org.bottom <= name.top + 1, cls,
				centered: cy === null ? null : Math.abs(cy - barCy) < 24,
				icon: btn ? !!btn.querySelector('svg.kzc-icon') : null,
				tip: btn ? btn.getAttribute('title') : null,
				text: btn ? btn.textContent.trim() : null,
			};
		});
		expect(m.orgAbove).toBe(true);
		if (m.cls.length) {
			expect(m.cls).toContain('kzc-btn');
			expect(m.cls).not.toContain('kzc-btn--primary');
			expect(m.centered).toBe(true);
			expect(m.icon).toBe(true); // check-circle leading icon
			expect(m.text).toMatch(/schließen|Close request/i); // label kept
			expect(m.tip).toBeTruthy(); // hover tooltip carries the action name
		}
	});

	test('client + state filters fire the right query params', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		// quiet refresh keeps the old table painted while the refetch runs —
		// a DOM wait resolves early and races the request event; wait on the wire
		const reqsHit = (re) => page.waitForResponse(r => /\/api\/portal\/requests(\?|$)/.test(r.url()) && re.test(r.url()), { timeout: 20000 });
		// state filter → ?state=closed ('open' is already the default — a
		// no-op choice correctly refires nothing, so pick a real change)
		let hit = reqsHit(/[?&]state=closed/);
		await page.selectOption('#kzc-f-state', 'closed');
		await hit;
		// client combobox → ?orgId=<picked org id>
		const cinp = page.locator('#kzc-f-client');
		await cinp.click(); // focus browses the roster
		const cres = page.locator('#kzc-f-client-results');
		await cres.waitFor({ state: 'visible' });
		const firstOpt = cres.locator('li[role="option"][data-id]').first();
		const firstOrg = await firstOpt.getAttribute('data-id');
		hit = reqsHit(new RegExp('[?&]orgId=' + firstOrg + '([&#]|$)'));
		await firstOpt.click();
		await hit;
		// mine scope select → ?mine=1
		hit = reqsHit(/[?&]mine=1/);
		await page.selectOption('#kzc-f-mine', '1');
		await hit;
		// the wire resolves before the rebuilt panel re-attaches — wait for
		// the fresh select node, not a stale query
		await page.locator('#kzc-f-state').waitFor({ state: 'attached' });
		// values carry the raw enum; labels are real (non-empty) text
		const pairs = await page.evaluate(() => [...document.querySelectorAll('#kzc-f-state option')].map(o => [o.value, o.textContent.trim()]));
		expect(pairs.map(p => p[0])).toEqual(['', 'open', 'complete', 'closed']);
		expect(pairs.every(p => p[1].length > 0)).toBe(true);
	});

	test('open is the default state filter — terminal requests hidden until opted in', async ({ page }) => {
		const seen = [];
		page.on('request', r => { if (/\/api\/portal\/requests(\?|$)/.test(r.url())) seen.push(r.url()); });
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		// first fetch must already carry state=open — never an unfiltered load,
		// and the select must truthfully show what it filters
		expect(seen.length).toBeGreaterThan(0);
		expect(seen.every(u => /[?&]state=open/.test(u))).toBe(true);
		expect(await page.evaluate(() => document.querySelector('#kzc-f-state').value)).toBe('open');
		const groups0 = await page.evaluate(() => [...document.querySelectorAll('.kzc-req-group__badges .kzc-badge__label')].map(b => b.textContent.trim()));
		expect(groups0.every(s => !/^(complete|closed|abgeschlossen|geschlossen)$/i.test(s))).toBe(true);
		// every terminal enum option must still work — wire waits, same
		// quiet-refresh race as the filter test above
		for (const state of ['complete', 'closed']) {
			const hit = page.waitForResponse(r => /\/api\/portal\/requests(\?|$)/.test(r.url()) && new RegExp('[?&]state=' + state + '([&#]|$)').test(r.url()), { timeout: 20000 });
			await page.selectOption('#kzc-f-state', state);
			await hit;
		}
		// and "All states" lifts the filter entirely
		const unfiltered = page.waitForResponse(r => /\/api\/portal\/requests(\?|$)/.test(r.url()), { timeout: 20000 });
		await page.selectOption('#kzc-f-state', '');
		expect((await unfiltered).url()).not.toMatch(/[?&]state=/);
	});

	test('header lead sits under the title, filter is a recipe-A panel', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		// UX-11: requests is a tab under the Intake chrome — the page lead is
		// the intake lead now; the old per-view lead no longer owns the header.
		await expect(page.locator('.kzc-page-header__lead')).toHaveText(/Files that arrived|Eingegangene Dateien/);
		const panel = page.locator('.kzc-filter-panel--requests');
		await expect(panel.locator('.kzc-filter-panel__head')).toHaveCount(0);
		await expect(panel.locator('button[type="submit"]')).toHaveCount(0);
		await expect(panel.locator('[data-filter-clear]')).toHaveAttribute('aria-label', /Clear|Zurücksetzen/);
		// §3.6b recipe-A — the same panel chrome as the board filter
		const fltOk = await page.evaluate(() => {
			const f = document.querySelector('.kzc-filter-panel');
			return !!f && !!f.querySelector('form[role="search"]') && !!f.closest('#kzc-body') && !f.closest('.kzc-page-header');
		});
		expect(fltOk).toBe(true);
	});

	test('filter labels sit above fields, scope select is not a chip, upload kind badge hidden', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		const m = await page.evaluate(() => {
			const lbl = document.querySelector('label[for="kzc-f-client"]');
			const sel = document.querySelector('#kzc-f-client');
			const mine = document.querySelector('#kzc-f-mine');
			const badges = [...document.querySelectorAll('.kzc-req-item__kind .kzc-badge')].map(b => b.textContent.trim());
			return {
				labelAbove: lbl.getBoundingClientRect().bottom <= sel.getBoundingClientRect().top + 1,
				labelFor: lbl.getAttribute('for'),
				mineTag: mine && mine.tagName,
				mineCls: mine ? [...mine.classList] : [],
				uploadBadges: badges.filter(b => /upload|hochladen/i.test(b)),
			};
		});
		expect(m.labelFor).toBe('kzc-f-client'); // explicit for → a11y
		expect(m.labelAbove).toBe(true);
		expect(m.mineTag).toBe('SELECT'); // a select, not a checkbox — chips read "Scope: Only my clients"
		expect(m.mineCls).toContain('kzc-input');
		expect(m.mineCls).not.toContain('kzc-check'); // no chip outline
		expect(m.uploadBadges).toEqual([]); // upload is the default — only confirm/form earn a badge
	});

	test('new-request dialog grows document rows poll-style and submits each', async ({ page }) => {
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		await page.waitForSelector('table.kzc-table--reqs, .kzc-empty-state', { timeout: 20000 });
		const posted = [];
		page.on('request', r => { if (r.method() === 'POST' && /\/api\/portal\/requests$/.test(r.url())) posted.push(r.postDataJSON()); });
		await page.locator('#kzc-page-actions .kzc-btn--primary').click();
		const dlg = page.locator('dialog.kzc-dialog[open]');
		await expect(dlg).toBeVisible();
		const list = dlg.locator('.kzc-itemlist');
		await expect(list).toBeVisible();
		await expect(list.locator('.kzc-itemlist__row')).toHaveCount(1); // one empty trailing row
		// the empty row's remove button stays hidden — it can never be deleted
		expect(await page.evaluate(() => getComputedStyle(document.querySelector('.kzc-itemlist__row .kzc-itemlist__remove')).visibility)).toBe('hidden');
		// typing in the trailing row spawns the next empty row
		await dlg.locator('#fd-title').fill('Playwright Probe ' + Date.now());
		await dlg.locator('#fd-orgId').click();
		await dlg.locator('#fd-orgId-results').waitFor({ state: 'visible' });
		await dlg.locator('#fd-orgId-results li[role="option"][data-id]').first().click();
		await list.locator('.kzc-itemlist__row').nth(0).locator('input').fill('Doc A');
		await expect(list.locator('.kzc-itemlist__row')).toHaveCount(2);
		await list.locator('.kzc-itemlist__row').nth(1).locator('input').fill('Doc B');
		await expect(list.locator('.kzc-itemlist__row')).toHaveCount(3);
		// remove the middle row — values + numbering survive
		await list.locator('.kzc-itemlist__row').nth(1).locator('.kzc-itemlist__remove').click();
		await expect(list.locator('.kzc-itemlist__row')).toHaveCount(2);
		// removing every content row still leaves the empty trailing row — never 0
		await list.locator('.kzc-itemlist__row').nth(0).locator('.kzc-itemlist__remove').click();
		await expect(list.locator('.kzc-itemlist__row')).toHaveCount(1);
		// refill both docs through the empty rows, then check a11y numbering
		await list.locator('.kzc-itemlist__row').nth(0).locator('input').fill('Doc A');
		await list.locator('.kzc-itemlist__row').nth(1).locator('input').fill('Doc C');
		await expect(list.locator('.kzc-itemlist__row')).toHaveCount(3);
		const labels = await page.evaluate(() => [...document.querySelectorAll('dialog .kzc-itemlist input')].map(i => i.getAttribute('aria-label')));
		expect(labels).toEqual(['Document 1', 'Document 2', 'Document 3']);
		// submit — every typed row must reach the API as its own item
		await dlg.locator('.kzc-dialog__actions .kzc-btn--primary').click();
		await expect(dlg).toBeHidden({ timeout: 10000 });
		expect(posted.length).toBe(1);
		const items = (posted[0].items || []).map(i => i.label);
		expect(items).toEqual(['Doc A', 'Doc C']);
	});

	test('mobile card mode keeps rows readable, no horizontal scroll', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 800 });
		await page.goto('/index.php/apps/kanzleicheck/?view=requests', { waitUntil: 'domcontentloaded' });
		const table = page.locator('table.kzc-table--reqs');
		await expect(table.or(page.locator('.kzc-empty-state'))).toBeVisible({ timeout: 20000 });
		if (await table.isVisible()) {
			for (const width of [320, 375, 768]) {
				await page.setViewportSize({ width, height: 800 });
				await page.waitForFunction(() => {
					const el = document.querySelector('.kzc-req-group__main');
					return el && getComputedStyle(el).flexBasis === '100%';
				});
				const layout = await page.evaluate(() => {
					const tr = document.querySelector('.kzc-req-group > tr:not(.kzc-req-group__head)');
					const before = document.querySelector('.kzc-table--cards td[data-cell]');
					const group = document.querySelector('.kzc-req-group');
					const rect = (el) => el ? el.getBoundingClientRect() : null;
					const bar = group && rect(group.querySelector('.kzc-req-group__bar'));
					const main = group && rect(group.querySelector('.kzc-req-group__main'));
					const org = group && rect(group.querySelector('.kzc-req-group__org'));
					const nameEl = group && group.querySelector('.kzc-req-group__name');
					const name = nameEl && rect(nameEl);
					const badges = group && rect(group.querySelector('.kzc-req-group__badges'));
					const actions = group && rect(group.querySelector('.kzc-req-group__actions'));
					const button = group && rect(group.querySelector('.kzc-req-group__actions .kzc-btn'));
					return {
						trDisplay: tr ? getComputedStyle(tr).display : null,
						labelShown: before ? getComputedStyle(before, '::before').content !== 'none' : null,
						docW: document.documentElement.scrollWidth,
						winW: window.innerWidth,
						bar, main, org, name, badges, actions, button,
						nameWrap: nameEl ? getComputedStyle(nameEl).overflowWrap : null,
						nameBreak: nameEl ? getComputedStyle(nameEl).wordBreak : null,
					};
				});
				expect(layout.trDisplay).toBe('block'); // card collapse active
				expect(layout.labelShown).toBe(true);   // data-cell labels present
				expect(layout.docW).toBeLessThanOrEqual(layout.winW); // no h-scroll
				expect(layout.main.width).toBeGreaterThanOrEqual(layout.bar.width - 1);
				expect(layout.org.width).toBeGreaterThanOrEqual(layout.main.width - 1);
				expect(layout.name.width).toBeGreaterThanOrEqual(layout.main.width - 1);
				expect(layout.badges.width).toBeGreaterThanOrEqual(layout.main.width - 1);
				expect(layout.nameWrap).toBe('break-word');
				expect(layout.nameBreak).not.toBe('break-all');
				if (layout.actions && layout.button) {
					expect(layout.actions.width).toBeGreaterThanOrEqual(layout.main.width - 1);
					expect(layout.actions.top).toBeGreaterThanOrEqual(layout.main.bottom - 1);
					expect(layout.button.height).toBeGreaterThanOrEqual(44);
					expect(layout.button.right).toBeLessThanOrEqual(layout.bar.right + 1);
				}
			}
		}
	});
});
