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
});
