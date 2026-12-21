// @ts-check
/**
 * Logged-in client shell: sidebar, Tasks and Settings as separate sections,
 * phone menu that can be closed with Escape. No staff session required.
 */
const { test, expect } = require('@playwright/test');
const { AxeBuilder } = require('@axe-core/playwright');

const APP = '/index.php/apps/kanzleicheck';

async function openPortal(page) {
	await page.route('**/portal/api/**', (route) => route.abort());
	await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
	await page.locator('#kzc-portal-nav').waitFor({ state: 'attached' });
}

test.describe('client portal shell', () => {
	test('wide layout is a sidebar with Tasks and Settings, not More', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await openPortal(page);
		const nav = page.locator('#kzc-portal-nav');
		await expect(nav).toBeVisible();
		await expect(page.locator('.kzc-tabbar')).toHaveCount(0);
		await expect(page.locator('[data-view="more"]')).toHaveCount(0);
		const ids = await page.locator('.kzc-nav__link[data-view]').evaluateAll((els) => els.map((el) => el.getAttribute('data-view')));
		expect(ids).toEqual(['start', 'chat', 'docs', 'tasks', 'settings']);
		await expect(page.locator('[data-view="tasks"] .kzc-nav__name')).toHaveText(/^(Tasks|Aufgaben)$/);
		await expect(page.locator('[data-view="settings"] .kzc-nav__name')).toHaveText(/^(Settings|Einstellungen)$/);
		await expect(page.locator('#kzc-portal-nav-toggle')).toBeHidden();
		const box = await nav.boundingBox();
		expect(box).not.toBeNull();
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.width).toBeGreaterThanOrEqual(240);
		const stage = await page.locator('.kzc-portal__stage').boundingBox();
		expect(stage.x).toBeGreaterThanOrEqual(box.x + box.width - 2);
		expect(stage.width).toBeGreaterThan(700);
		const stripe = await page.locator('.kzc-stripe').first().boundingBox();
		expect(stripe.height).toBeGreaterThanOrEqual(19);
		expect(stripe.height).toBeLessThanOrEqual(21);
		expect(stripe.y).toBeLessThanOrEqual(1);
		expect(stripe.width).toBeGreaterThan(1000);
		expect(box.y).toBeGreaterThanOrEqual(18);
	});

	test('phone menu opens on the first section and Escape closes it', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 800 });
		await openPortal(page);
		const toggle = page.locator('#kzc-portal-nav-toggle');
		const nav = page.locator('#kzc-portal-nav');
		await expect(toggle).toBeVisible();
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(nav).toHaveAttribute('inert', '');
		const closed = await nav.boundingBox();
		expect(closed.x + closed.width).toBeLessThanOrEqual(0);

		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await expect(nav).not.toHaveAttribute('inert', '');
		await expect.poll(async () => (await nav.boundingBox()).x).toBeGreaterThanOrEqual(0);
		expect((await nav.boundingBox()).width).toBeGreaterThan(200);
		await expect(page.locator('[data-view="start"]')).toBeFocused();

		await page.mouse.click(370, 420);
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(nav).toHaveAttribute('inert', '');

		await toggle.click();
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Escape');
		await expect(toggle).toHaveAttribute('aria-expanded', 'false');
		await expect(nav).toHaveAttribute('inert', '');
		await expect(toggle).toBeFocused();
		await expect.poll(async () => {
			const b = await nav.boundingBox();
			return b.x + b.width;
		}).toBeLessThanOrEqual(0);
	});

	test('start list is a table, confirm only a confirmation, and a wrong confirm is a toast', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const explained = 'This item needs a file. Confirm only is for items that ask you to confirm, without uploading a file.';
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({
				me: { name: 'Jonas Hansen' },
				orgs: [{ id: 1, name: 'Bäckerei Hansen', bookingUrl: 'https://book.example/slot' }],
			});
			if (url.includes('/contact')) {
				return ok({ contacts: [
					{ name: 'Ada', email: 'ada@example.com' },
					{ name: 'Bad', email: 'javascript:alert(1)' },
				] });
			}
			if (url.includes('/unread')) return ok({ messages: 0 });
			if (url.includes('/todo')) {
				return ok({
					todo: [
						{
							kind: 'request', id: 5, itemId: 6, title: '<img src=x>',
							itemKind: 'upload', hint: 'Scan of the list', rejectReason: 'illegible',
							deadline: '2026-12-31', overdue: true, state: 'rejected',
							requestTitle: 'Unterlagen 2025',
						},
						{ kind: 'request', id: 5, itemId: 3, title: 'Keine Entgeltänderungen', itemKind: 'confirm', state: 'open', requestTitle: 'Unterlagen 2025' },
						{
							kind: 'request', id: 9, itemId: 8, title: 'Darlehensvertrag Scan',
							itemKind: 'upload', state: 'delivered', requestTitle: 'Verträge',
							deliveredAt: '2026-12-08', deliveredFiles: ['scan-vertrag.pdf'],
						},
						{ kind: 'request', id: 9, itemId: 7, title: 'Empfang bestätigt', itemKind: 'confirm', state: 'delivered', requestTitle: 'Verträge' },
					],
				});
			}
			if (url.includes('/confirm')) {
				return route.fulfill({
					status: 409,
					contentType: 'application/json',
					body: JSON.stringify({ success: false, error: 'NOT_A_CONFIRMATION', message: explained }),
				});
			}
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		const table = page.locator('#kzc-todo');
		await expect(table).toBeVisible();
		await expect(page.locator('.kzc-start .kzc-card')).toHaveCount(0);
		await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
		await expect(page.locator('a[href="mailto:ada@example.com"]')).toBeVisible();
		await expect(page.locator('a[href="https://book.example/slot"]')).toBeVisible();
		const headers = await table.locator('thead th').allTextContents();
		const uploadRow = table.locator('tbody tr', { hasText: '<img src=x>' });
		await expect(uploadRow).toBeVisible();
		await expect(uploadRow.locator('img')).toHaveCount(0);
		const labels = await uploadRow.locator('td').evaluateAll((cells) => cells.map((cell) => cell.getAttribute('data-label')));
		expect(labels).toEqual(headers);
		await expect(uploadRow.locator('[data-kzc-action="upload"]')).toBeVisible();
		await expect(uploadRow.locator('[data-kzc-action="confirm"]')).toHaveCount(0);
		await expect(uploadRow).toContainText('Scan of the list');
		await expect(uploadRow.locator('.kzc-field-error')).toContainText('illegible');
		await expect(uploadRow).toContainText('2026-12-31');
		// Rejected in the Status cell + Overdue in the Due cell are both danger
		await expect(uploadRow.locator('.kzc-badge--danger')).toHaveCount(2);
		await expect(uploadRow.locator('.kzc-badge--danger').first()).toBeVisible();
		const confirmRow = table.locator('tbody tr', { hasText: 'Keine Entgeltänderungen' });
		await expect(confirmRow.locator('[data-kzc-action="confirm"]')).toBeVisible();
		await expect(confirmRow.locator('[data-kzc-action="upload"]')).toHaveCount(0);
		// Items group under their request title; delivered rows move to the
		// review table — an upload there is Replace, a confirm has none.
		await expect(table.locator('tr.kzc-todo-group', { hasText: 'Unterlagen 2025' })).toBeVisible();
		const waiting = page.locator('#kzc-todo-waiting');
		await expect(waiting).toBeVisible();
		await expect(page.locator('.kzc-start__subhead').filter({ hasText: /Waiting for review|Wartet auf Prüfung/ })).toBeVisible();
		await expect(waiting.locator('tr.kzc-todo-group', { hasText: 'Verträge' })).toBeVisible();
		const sentRow = waiting.locator('tbody tr', { hasText: 'Darlehensvertrag Scan' });
		await expect(sentRow).toBeVisible();
		await expect(sentRow).toContainText('scan-vertrag.pdf');
		await expect(sentRow.locator('.kzc-badge--success')).toBeVisible();
		await expect(sentRow.locator('[data-kzc-action="replace"]')).toBeVisible();
		await expect(sentRow.locator('[data-kzc-action="upload"]')).toHaveCount(0);
		const sentConfirm = waiting.locator('tbody tr', { hasText: 'Empfang bestätigt' });
		await expect(sentConfirm).toBeVisible();
		await expect(sentConfirm.locator('[data-kzc-action]')).toHaveCount(0);
		const tableBox = await table.boundingBox();
		const buttonBox = await uploadRow.locator('[data-kzc-action="upload"]').boundingBox();
		expect(buttonBox.width).toBeLessThan(tableBox.width * 0.7);
		expect(buttonBox.width).toBeGreaterThanOrEqual(112);
		expect(buttonBox.width).toBeLessThanOrEqual(272);
		expect(buttonBox.height).toBeGreaterThanOrEqual(48);
		await confirmRow.locator('[data-kzc-action="confirm"]').click();
		const toast = page.locator('.kzc-toast--error');
		await expect(toast).toBeVisible();
		await expect(toast).toContainText('needs a file');
		await expect(page.locator('#kzc-live')).toHaveText('');
		const toastBox = await toast.boundingBox();
		expect(toastBox.x).toBeGreaterThan(600);
		expect(toastBox.y).toBeGreaterThan(400);

		await page.setViewportSize({ width: 390, height: 800 });
		await expect(uploadRow.locator('[data-kzc-action="upload"]')).toBeVisible();
		const thead = await table.locator('thead').boundingBox();
		expect(thead.height).toBeLessThan(2);
		const overflows = await page.locator('.kzc-start .kzc-table-wrap').evaluateAll((nodes) => nodes.map((node) => node.scrollWidth - node.clientWidth));
		overflows.forEach((overflow) => expect(overflow).toBeLessThanOrEqual(1));
	});

	test('chat has no card wrapper and keeps the reply box on screen', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const messages = Array.from({ length: 40 }, (_, i) => ({
			id: i + 1,
			body: i === 3
				? 'https://example.invalid/unterlagen/' + 'a'.repeat(180)
				: `Nachricht ${i + 1} für die Bäckerei Hansen, lang genug um eine Zeile zu füllen.`,
			mine: i % 2 === 0,
			kind: i % 2 === 0 ? 'client' : 'staff',
			authorName: i % 2 === 0 ? 'Jonas Hansen' : 'Kanzlei',
			createdAt: '2026-12-21T10:00:00+00:00',
		}));
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/messages')) return ok({ messages, lastRead: 40, pinnedCount: 0, pollAfterMs: 60000 });
			if (url.includes('/unread')) return ok({ messages: 0 });
			if (url.includes('/read')) return ok({});
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('[data-view="chat"]').click();
		const composer = page.locator('#kzc-cf');
		const list = page.locator('#kzc-msgs');
		await expect(composer).toBeVisible();
		await expect(page.locator('#kzc-view .kzc-card')).toHaveCount(0);
		await expect(page.locator('#kzc-view .kzc-card__header')).toHaveCount(0);
		await expect(page.locator('#kzc-view')).not.toContainText('Your conversation with the office');
		await expect(list.locator('.kzc-msg')).toHaveCount(40);
		const fit = await page.evaluate(() => {
			const composer = document.querySelector('#kzc-cf');
			const thread = document.querySelector('.kzc-thread');
			const list = document.querySelector('#kzc-msgs');
			const bubble = list.querySelector('.kzc-msg');
			const cr = composer.getBoundingClientRect();
			const tr = thread.getBoundingClientRect();
			const lr = list.getBoundingClientRect();
			const br = bubble.getBoundingClientRect();
			const ts = getComputedStyle(thread);
			return {
				composerBottom: cr.bottom,
				composerTop: cr.top,
				viewH: window.innerHeight,
				pageScroll: document.documentElement.scrollHeight - window.innerHeight,
				listScrolls: list.scrollHeight > list.clientHeight + 8,
				bubblePastThread: br.right - tr.right,
				listPastThread: lr.bottom - tr.bottom,
				composerPastThread: cr.bottom - tr.bottom,
				threadBorder: ts.borderTopWidth,
				threadBackground: ts.backgroundColor,
			};
		});
		expect(fit.composerBottom).toBeLessThanOrEqual(fit.viewH + 1);
		expect(fit.composerTop).toBeGreaterThan(200);
		expect(fit.pageScroll).toBeLessThanOrEqual(1);
		expect(fit.listScrolls).toBe(true);
		expect(fit.bubblePastThread).toBeLessThanOrEqual(1);
		expect(fit.listPastThread).toBeLessThanOrEqual(1);
		expect(fit.composerPastThread).toBeLessThanOrEqual(1);
		expect(fit.threadBorder).toBe('0px');
		expect(fit.threadBackground === 'rgba(0, 0, 0, 0)' || fit.threadBackground === 'transparent').toBe(true);
		const radii = await page.evaluate(() => {
			const msg = getComputedStyle(document.querySelector('#kzc-msgs .kzc-msg'));
			const pill = getComputedStyle(document.querySelector('.kzc-fieldpill'));
			return { bubble: msg.borderBottomLeftRadius, field: pill.borderTopLeftRadius };
		});
		expect(radii.field).toBe(radii.bubble);
	});

	test('chat groups a run, keeps search off the thread, and names the contact', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const messages = [
			{ id: 1, body: 'One', mine: false, kind: 'staff', authorName: 'Ada Berger', createdAt: '2020-06-15T12:00:00Z' },
			{ id: 2, body: 'Two', mine: false, kind: 'staff', authorName: 'Ada Berger', createdAt: '2020-06-15T12:01:00Z' },
			{ id: 3, body: 'Three', mine: true, kind: 'client', authorName: 'Jonas', createdAt: '2020-06-15T12:02:00Z' },
		];
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/contact')) return ok({ contacts: [{ name: 'Ada Berger', role: 'Tax', avatarUrl: 'https://example.invalid/avatar.png' }] });
			if (url.includes('/messages') && url.includes('q=')) {
				return ok({ hits: [{ id: 1, authorKind: 'staff', authorName: 'Ada Berger', preview: 'One', createdAt: '2020-06-15T12:00:00Z' }] });
			}
			if (url.includes('/messages')) return ok({ messages, lastRead: 3, pinnedCount: 0, pollAfterMs: 60000 });
			if (url.includes('/unread')) return ok({ messages: 0 });
			if (url.includes('/read')) return ok({});
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('[data-view="chat"]').click();
		const rows = page.locator('#kzc-msgs .kzc-msg');
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(0).locator('.kzc-msg__who')).toHaveText('Ada Berger');
		await expect(rows.nth(1).locator('.kzc-msg__who')).toHaveCount(0);
		await expect(rows.nth(1)).toHaveClass(/kzc-msg--cont/);
		await expect(rows.nth(0).locator('time')).toBeVisible();
		await expect(rows.nth(1).locator('time')).toBeVisible();
		await expect(rows.nth(2).locator('.kzc-msg__who')).toHaveCount(0);
		await expect(page.locator('.kzc-fieldpill .kzc-fmt .kzc-composer__attach')).toBeVisible();
		await expect(page.locator('.kzc-fieldpill .kzc-fmt [data-fmt="bold"]')).toBeVisible();
		await expect(page.locator('.kzc-fieldpill .kzc-fmt [data-fmt="italic"]')).toBeVisible();
		await expect(page.locator('#kzc-search-toggle .kzc-chathead__label')).toHaveText('Search');
		await expect(page.locator('.kzc-fmt [data-fmt="link"]')).toHaveCount(0);
		await expect(page.locator('#kzc-cm')).toHaveAttribute('rows', '1');
		const send = page.locator('#kzc-cf .kzc-composer__send');
		await expect(send).toBeDisabled();
		await page.locator('#kzc-cm').fill('Hi');
		await expect(send).toBeEnabled();
		await page.locator('#kzc-cm').fill('   ');
		await expect(send).toBeDisabled();
		await expect(page.locator('.kzc-chathead__title')).toHaveText('Ada Berger');
		await expect(page.locator('.kzc-chathead__role')).toHaveText('Tax');
		await expect(page.locator('#kzc-view h1')).not.toHaveText('Chat');
		await expect(page.locator('#kzc-msgsearch')).toBeHidden();
		await page.locator('#kzc-search-toggle').click();
		await expect(page.locator('#kzc-msgsearch')).toBeVisible();
		await page.locator('#kzc-msgq').fill('On');
		await page.locator('#kzc-msgq').press('Enter');
		const composerBg = await page.locator('#kzc-cf').evaluate((node) => getComputedStyle(node).backgroundColor);
		expect(composerBg === 'rgba(0, 0, 0, 0)' || composerBg === 'transparent').toBe(true);
		await expect(page.locator('#kzc-hits .kzc-hit')).toHaveCount(1);
		await expect(rows).toHaveCount(3);
		await page.setViewportSize({ width: 390, height: 800 });
		const overflow = await page.locator('.kzc-thread').evaluate((node) => node.scrollWidth - node.clientWidth);
		expect(overflow).toBeLessThanOrEqual(1);
		await page.locator('.kzc-composer__attach').click();
		const menuFit = await page.evaluate(() => {
			const menu = document.querySelector('.kzc-composer__attachmenu .kzc-kebab-menu');
			const thread = document.querySelector('.kzc-thread');
			const mr = menu.getBoundingClientRect();
			const tr = thread.getBoundingClientRect();
			const weight = getComputedStyle(menu.querySelector('.kzc-kebab-menu__item')).fontWeight;
			return { left: mr.left, right: mr.right, tLeft: tr.left, tRight: tr.right, weight, hidden: menu.hidden };
		});
		expect(menuFit.hidden).toBe(false);
		expect(menuFit.left).toBeGreaterThanOrEqual(menuFit.tLeft - 1);
		expect(menuFit.right).toBeLessThanOrEqual(Math.min(menuFit.tRight, 390) + 1);
		expect(menuFit.weight === '400' || menuFit.weight === 'normal').toBe(true);
	});

	test('pinning a message marks it and shows it on the thread', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const pinnedIds = [];
		const messages = [
			{ id: 1, body: 'Keep this', mine: false, kind: 'staff', authorName: 'Ada Berger', createdAt: '2020-06-15T12:00:00Z', pinned: false },
			{ id: 2, body: 'And this', mine: true, kind: 'client', authorName: 'Jonas', createdAt: '2020-06-15T12:01:00Z', pinned: false },
		];
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/contact')) return ok({ contacts: [{ name: 'Ada Berger', role: 'Tax' }] });
			if (url.includes('/pin')) {
				const hit = url.match(/messages\/(\d+)\/pin/);
				const id = hit ? Number(hit[1]) : 0;
				let pin = true;
				try {
					const body = route.request().postDataJSON();
					pin = !(body && (body.pinned === 0 || body.pinned === '0' || body.pinned === false));
				} catch (e) { pin = true; }
				const at = pinnedIds.indexOf(id);
				if (pin && id && at < 0) pinnedIds.unshift(id);
				if (!pin && at >= 0) pinnedIds.splice(at, 1);
				return ok({ message: { id, pinned: pin } });
			}
			if (url.includes('/messages')) {
				const pinned = pinnedIds.map((id) => {
					const row = messages.find((m) => m.id === id);
					return { id, body: row ? row.body : '' };
				});
				return ok({
					messages: messages.map((m) => ({ ...m, pinned: pinnedIds.includes(m.id) })),
					lastRead: 2,
					pinnedCount: pinned.length,
					latestPinned: pinned[0] || null,
					pinned,
					pollAfterMs: 60000,
				});
			}
			if (url.includes('/unread')) return ok({ messages: 0 });
			if (url.includes('/read')) return ok({});
			if (url.includes('/todo')) return ok({ todo: [{ kind: 'request', title: 'January receipts' }] });
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('[data-view="chat"]').click();
		const rows = page.locator('#kzc-msgs .kzc-msg');
		await rows.nth(0).hover();
		await rows.nth(0).locator('.kzc-kebab').click();
		await rows.nth(0).locator('.kzc-kebab-menu__item', { hasText: 'Pin' }).click();
		await rows.nth(1).hover();
		await rows.nth(1).locator('.kzc-kebab').click();
		await rows.nth(1).locator('.kzc-kebab-menu__item', { hasText: 'Pin' }).click();
		await expect(page.locator('.kzc-pinbar__row')).toHaveCount(2);
		await expect(page.locator('.kzc-pinbar__row').nth(0)).toContainText('And this');
		await expect(page.locator('.kzc-pinbar__row').nth(1)).toContainText('Keep this');
		const pinFit = await page.evaluate(() => {
			const bar = document.querySelector('#kzc-pinbar');
			const br = bar.getBoundingClientRect();
			return [...bar.querySelectorAll('.kzc-pinbar__row')].map((row) => {
				const rr = row.getBoundingClientRect();
				const text = row.querySelector('.kzc-pinbar__txt').getBoundingClientRect();
				return {
					rowInside: rr.top >= br.top - 1 && rr.bottom <= br.bottom + 1,
					textInside: text.top >= rr.top + 1 && text.bottom <= rr.bottom - 1,
					rowTall: rr.height >= 48,
				};
			});
		});
		expect(pinFit.every((row) => row.rowInside && row.textInside && row.rowTall)).toBe(true);
		await expect(page.locator('#kzc-ask')).toBeVisible();
		const pinGap = await page.evaluate(() => {
			const rows = [...document.querySelectorAll('.kzc-pinbar__row')];
			const a = rows[0].getBoundingClientRect();
			const b = rows[1].getBoundingClientRect();
			const ask = document.getElementById('kzc-ask');
			const askGap = ask ? rows[0].getBoundingClientRect().top - ask.getBoundingClientRect().bottom : null;
			return { betweenPins: b.top - a.bottom, askToPin: askGap };
		});
		expect(pinGap.betweenPins).toBeGreaterThanOrEqual(6);
		expect(pinGap.askToPin).toBeGreaterThanOrEqual(6);
		expect(Math.abs(pinGap.askToPin - pinGap.betweenPins)).toBeLessThanOrEqual(1);
		const fieldBox = await page.locator('#kzc-cm').evaluate((el) => {
			const cs = getComputedStyle(el);
			const h = el.getBoundingClientRect().height;
			const top = parseFloat(cs.paddingTop);
			const bottom = parseFloat(cs.paddingBottom);
			const line = parseFloat(cs.lineHeight);
			return { top, bottom, h, line, textMid: top + line / 2 };
		});
		expect(fieldBox.h).toBeGreaterThanOrEqual(46);
		expect(fieldBox.h).toBeLessThanOrEqual(52);
		expect(Math.abs(fieldBox.top - fieldBox.bottom)).toBeLessThanOrEqual(1);
		expect(Math.abs(fieldBox.h / 2 - fieldBox.textMid)).toBeLessThanOrEqual(2);
		await expect(page.locator('.kzc-pinbar__unpin')).toHaveCount(2);
		await expect(page.locator('.kzc-msg__pinned')).toHaveCount(2);
		await expect(page.locator('dialog[open]')).toHaveCount(0);
		await page.locator('.kzc-pinbar__row', { hasText: 'Keep this' }).click();
		await expect(page.locator('dialog[open]')).toHaveCount(0);
		await expect(rows.nth(0)).toHaveClass(/kzc-msg--hl/);
		await page.locator('.kzc-pinbar__row', { hasText: 'And this' }).locator('.kzc-pinbar__unpin').click();
		await expect(page.locator('.kzc-pinbar__row')).toHaveCount(1);
		await expect(page.locator('.kzc-pinbar__row')).toContainText('Keep this');
		await expect(page.locator('.kzc-msg__pinned')).toHaveCount(1);
	});

	test('a staff uid is shown as the office, and read follows the office cursor', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const messages = [
			{ id: 1, body: 'Mine early', mine: true, kind: 'client', authorName: 'Jonas', createdAt: '2020-06-15T12:00:00Z' },
			{ id: 2, body: 'From the desk', mine: false, kind: 'staff', authorName: 'uid-ada', author: 'uid-ada', createdAt: '2020-06-15T12:01:00Z' },
			{ id: 3, body: 'Mine later', mine: true, kind: 'client', authorName: 'Jonas', createdAt: '2020-06-15T12:02:00Z' },
		];
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/contact')) return ok({ contacts: [] });
			if (url.includes('/messages')) return ok({ messages, lastRead: 0, counterpartRead: 2, pinnedCount: 0, pollAfterMs: 60000 });
			if (url.includes('/unread')) return ok({ messages: 0 });
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('[data-view="chat"]').click();
		const rows = page.locator('#kzc-msgs .kzc-msg');
		await expect(rows).toHaveCount(3);
		await expect(rows.nth(1).locator('.kzc-msg__who')).toHaveText('The office');
		await expect(rows.nth(1)).not.toContainText('uid-ada');
		await expect(rows.nth(0).locator('.kzc-msg__receipt')).toHaveText('Read');
		await expect(rows.nth(2).locator('.kzc-msg__receipt')).toBeHidden();
	});

	test('an optimistic send becomes one server bubble', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		let releasePost;
		const gate = new Promise((resolve) => { releasePost = resolve; });
		let posted = null;
		let released = false;
		await page.route('**/portal/api/**', async (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/contact')) return ok({ contacts: [{ name: 'Ada Berger', role: 'Tax' }] });
			if (url.includes('/messages') && route.request().method() === 'POST') {
				posted = route.request().postDataJSON();
				await gate;
				released = true;
				return ok({ message: { id: 9, clientUuid: posted.clientUuid } });
			}
			if (url.includes('/messages')) {
				const messages = released ? [{
					id: 9, body: posted.body, mine: true, kind: 'client', authorName: 'Jonas',
					clientUuid: posted.clientUuid, createdAt: '2020-06-15T12:00:00Z',
				}] : [];
				return ok({ messages, lastRead: 0, counterpartRead: 0, pinnedCount: 0, pollAfterMs: 60000 });
			}
			if (url.includes('/unread') || url.includes('/read')) return ok({ messages: 0 });
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('[data-view="chat"]').click();
		await page.locator('#kzc-cm').fill('Hello there');
		await page.locator('#kzc-cf .kzc-composer__send').click();
		await expect(page.locator('#kzc-msgs .kzc-msg--pending')).toHaveCount(1);
		await expect(page.locator('#kzc-msgs .kzc-msg--pending')).toContainText('Hello there');
		await expect(page.locator('#kzc-msgs .kzc-msg--pending .kzc-msg__receipt')).toHaveText('Sending…');
		await expect(page.locator('#kzc-cm')).toHaveValue('');
		releasePost();
		await expect(page.locator('#kzc-msgs .kzc-msg--pending')).toHaveCount(0);
		await expect(page.locator('#kzc-msgs .kzc-msg')).toHaveCount(1);
		await expect(page.locator('#kzc-msgs .kzc-msg')).toContainText('Hello there');
	});

	test('a failed to-do load is not shown as all done', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/todo')) {
				return route.fulfill({
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify({ success: false, message: 'The list could not be loaded.' }),
				});
			}
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		const table = page.locator('#kzc-todo');
		await expect(table).toBeVisible();
		await expect(table).toContainText('The list could not be loaded.');
		await expect(table.locator('.kzc-empty__title')).toHaveCount(0);
		await expect(table.locator('[role="alert"]')).toBeVisible();
	});

	test('tasks lead with what needs attention and park finished work underneath', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		const xss = '<img src=x onerror=alert(1)>';
		const tasks = [
			{ id: 1, title: xss, note: 'Bring the receipts', statusKey: 'new', statusLabel: 'Eingang', priority: 'normal', dueDate: '2020-01-05', doneAt: null, assigneeName: null },
			{ id: 2, title: 'Payroll urgent', statusKey: 'in_progress', statusLabel: 'In Bearbeitung', priority: 'urgent', dueDate: '2099-06-01', doneAt: null, assigneeName: null },
			{ id: 3, title: 'Overdue urgent', statusKey: 'waiting', statusLabel: 'In Abstimmung', priority: 'urgent', dueDate: '2020-01-01', doneAt: null, assigneeName: null },
			{ id: 4, title: 'High review', statusKey: 'in_progress', statusLabel: 'In Bearbeitung', priority: 'high', dueDate: '2099-03-01', doneAt: null, assigneeName: null },
			{ id: 5, title: 'Soon', statusKey: 'new', statusLabel: 'Eingang', priority: 'low', dueDate: '2099-02-01', doneAt: null, assigneeName: null },
			{ id: 6, title: 'Later', statusKey: 'new', statusLabel: 'Eingang', priority: 'normal', dueDate: '2099-12-01', doneAt: null, assigneeName: null },
			{ id: 7, title: 'No date', statusKey: 'new', statusLabel: 'Eingang', priority: 'normal', dueDate: null, doneAt: null, assigneeName: null },
			{ id: 8, title: 'Old done', statusKey: 'done', statusLabel: 'Erledigt', priority: 'urgent', dueDate: '2020-01-01', doneAt: '2026-01-01', assigneeName: 'Martin' },
			{ id: 9, title: 'New done', statusKey: 'done', statusLabel: 'Erledigt', priority: 'high', dueDate: '2020-01-01', doneAt: '2026-06-01', assigneeName: null },
		];
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/tasks')) return ok({ tasks, boardOrder: ['new', 'in_progress', 'waiting', 'done'] });
			if (url.includes('/unread')) return ok({ messages: 0 });
			if (url.includes('/todo')) return ok({ todo: [] });
			if (url.includes('/contact')) return ok({ contacts: [] });
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-view h1').waitFor();
		await page.locator('[data-view="tasks"]').click();
		const open = page.locator('#kzc-tasklist > .kzc-tasklist .kzc-task__title');
		await expect(open).toHaveCount(7);
		await expect(open).toHaveText(['Overdue urgent', xss, 'Payroll urgent', 'High review', 'Soon', 'Later', 'No date']);
		await expect(page.locator('#kzc-tasklist img')).toHaveCount(0);
		await expect(page.locator('#kzc-tasklist .kzc-task__note')).toHaveText('Bring the receipts');
		const late = page.locator('.kzc-task', { hasText: 'Overdue urgent' });
		await expect(late).toHaveClass(/kzc-task--danger/);
		await expect(late).toContainText(/Overdue|Überfällig/);
		await expect(late).toContainText(/Urgent|Dringend/);
		await expect(late).toContainText('In Abstimmung');
		await expect(page.locator('.kzc-task', { hasText: 'High review' })).toHaveClass(/kzc-task--warning/);
		await expect(page.locator('.kzc-task', { hasText: 'Soon' })).not.toHaveClass(/kzc-task--(danger|warning)/);
		const done = page.locator('#kzc-tasks-done');
		await expect(done).toHaveText(/^(Done|Erledigt)$/);
		await expect(page.locator('#kzc-view h2')).toHaveCount(1);
		const doneTitles = page.locator('#kzc-tasklist > .kzc-tasksec .kzc-task__title');
		await expect(doneTitles).toHaveText(['New done', 'Old done']);
		const old = page.locator('.kzc-task', { hasText: 'Old done' });
		await expect(old).not.toHaveClass(/kzc-task--danger/);
		await expect(old).toContainText(/Handled by Martin|Zuständig: Martin/);
		await expect(page.locator('.kzc-task__hint a')).toHaveText(/Message us|Schreiben Sie uns/);
		await page.setViewportSize({ width: 390, height: 800 });
		const overflow = await page.evaluate(() => {
			const view = document.getElementById('kzc-view');
			const list = document.getElementById('kzc-tasklist');
			return view.scrollWidth <= view.clientWidth + 1 && list.scrollWidth <= list.clientWidth + 1;
		});
		expect(overflow).toBe(true);
		const audit = await new AxeBuilder({ page }).include('#kzc-view').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
		expect(audit.violations).toEqual([]);
	});

	test('a photo fills the bubble, the office wait is one line, and the conversation downloads as text', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.route('**/portal/api/**', (route) => {
			const url = route.request().url();
			const ok = (data) => route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data }),
			});
			if (url.includes('/session')) return ok({ csrf: 't' });
			if (url.endsWith('/orgs')) return ok({ me: { name: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
			if (url.includes('/messages')) return ok({
				messages: [{
					id: 1, body: 'The scan', mine: true, kind: 'client', authorName: 'Jonas',
					createdAt: '2026-12-21T10:00:00Z', uploadId: 9,
					attach: { name: 'scan.jpg', size: 12, mime: 'image/jpeg' },
				}],
				lastRead: 1, pinnedCount: 0, pollAfterMs: 60000,
			});
			if (url.includes('/todo')) return ok({ todo: [
				{ kind: 'approval', title: 'Ignore me' },
				{ kind: 'request', title: 'January receipts' },
			] });
			if (url.includes('/unread')) return ok({ messages: 0 });
			return ok({});
		});
		await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
		await page.locator('[data-view="chat"]').click();
		const ask = page.locator('#kzc-ask');
		await expect(ask).toHaveText('The office is waiting for January receipts');
		const askTone = await ask.evaluate((node) => {
			const c = getComputedStyle(node).borderInlineStartColor.match(/\d+/g).map(Number);
			return c[0] > c[2] + 40;
		});
		expect(askTone).toBe(true);
		await expect(page.locator('#kzc-download')).toHaveAttribute('href', /\/orgs\/1\/transcript$/);
		await expect(page.locator('#kzc-cf input[type="file"]')).toHaveCount(1);
		await expect(page.locator('.kzc-msg__attach')).toHaveCount(0);
		await expect(page.locator('.kzc-msg')).toContainText('The scan');
		const photoFit = await page.evaluate(() => {
			const bubble = document.querySelector('.kzc-msg');
			const btn = document.querySelector('.kzc-msg__photo');
			const img = btn.querySelector('img');
			const cs = getComputedStyle(bubble);
			const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
			return {
				btn: btn.getBoundingClientRect().width,
				inner: bubble.getBoundingClientRect().width - pad,
				maxH: getComputedStyle(img).maxHeight,
				fit: getComputedStyle(img).objectFit,
			};
		});
		expect(Math.abs(photoFit.btn - photoFit.inner)).toBeLessThan(2);
		expect(photoFit.maxH).toBe('200px');
		expect(photoFit.fit).toBe('contain');
		await page.locator('.kzc-msg__photo').click();
		const dlg = page.locator('dialog.kzc-photo');
		await expect(dlg).toBeVisible();
		await expect(dlg.locator('img')).toHaveAttribute('src', /\/chat\/files\/1$/);
		await expect(dlg.getByRole('link', { name: 'Download' })).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(dlg).toHaveCount(0);
		await page.locator('#kzc-cf input[type="file"]').setInputFiles({
			name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('hi'),
		});
		const office = page.locator('dialog .kzc-pick__card[data-v="office"]');
		await expect(office).toBeFocused();
		await expect(office).toContainText('Send this to the office');
		await expect(page.locator('dialog .kzc-pick__card[data-v="chat"]')).toContainText('Keep it in this chat');
		await office.click();
		const chip = page.locator('#kzc-atchip');
		await expect(chip).toBeVisible();
		const chipGrey = await chip.evaluate((node) => {
			const css = getComputedStyle(node).backgroundColor;
			const rgb = css.match(/rgba?\(([^)]+)\)/);
			const srgb = css.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
			const c = rgb
				? rgb[1].split(/[,/]/).map((s) => parseFloat(s)).slice(0, 3)
				: (srgb ? [srgb[1], srgb[2], srgb[3]].map((n) => parseFloat(n) * 255) : null);
			if (!c) return false;
			return Math.abs(c[0] - c[1]) < 20 && Math.abs(c[1] - c[2]) < 20;
		});
		expect(chipGrey).toBe(true);
		await ask.click();
		await expect(page.locator('#kzc-view h1')).toHaveText('To do');

		await page.setViewportSize({ width: 390, height: 800 });
		await page.locator('#kzc-portal-nav-toggle').click();
		await page.locator('[data-view="chat"]').click();
		await expect(page.locator('#kzc-cf input[type="file"]')).toHaveCount(2);
		await expect(page.locator('#kzc-cf input[capture="environment"]')).toHaveCount(1);
		await page.locator('.kzc-composer__attach').click();
		await expect(page.getByRole('menuitem', { name: 'Take a photo' })).toBeVisible();
	});
});
