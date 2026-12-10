// @ts-check
/**
 * Dokumente view: "Sent to the office" ledger + upload feedback.
 * Route-mocked (no server needed): the spec owns /portal/api/** responses.
 */
const { test, expect } = require('@playwright/test');

const APP = '/index.php/apps/kanzleicheck';

const UPLOADS = [
	{ id: 9, fileName: 'scan-<img src=x>.pdf', size: 2048, createdAt: '2026-12-08T14:03:00+00:00', state: 'eingesehen', duplicate: false, mine: true, by: 'Jonas Hansen' },
	{ id: 8, fileName: 'brief.pdf', size: 1500, createdAt: '2026-12-07T09:41:00+00:00', state: 'neu', duplicate: false, mine: false, by: 'Petra Hansen' },
	{ id: 7, fileName: 'mail.eml', size: 10, createdAt: '2026-12-06T08:00:00+00:00', state: 'abgelegt', duplicate: true, mine: false, by: 'e-mail intake' },
];

/** Routes every portal API call; uploads fixture is mutable per test. */
async function mockPortal(page, { uploads = UPLOADS, files = null, onUpload = null } = {}) {
	const state = { uploads };
	const shared = files ?? [{ id: 3, name: 'bescheid.pdf', size: 1048576, mtime: 0, mime: 'application/pdf' }];
	await page.route('**/portal/api/**', (route) => {
		const req = route.request();
		const url = req.url();
		const path = new URL(url).pathname;
		const ok = (data) => route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({ success: true, data }),
		});
		if (url.includes('/session')) return ok({ csrf: 't' });
		if (path.endsWith('/orgs')) return ok({ me: { id: 1, displayName: 'Jonas Hansen' }, orgs: [{ id: 1, name: 'Bäckerei Hansen' }] });
		if (req.method() === 'POST' && path.endsWith('/uploads')) return onUpload ? onUpload(route) : ok({ id: 42, duplicate: false });
		if (req.method() === 'GET' && path.endsWith('/uploads')) {
			// mirror the server contract: ?before=<id> keyset pages, 20/page, total always
			const before = Number(new URL(url).searchParams.get('before')) || 0;
			const rows = before ? state.uploads.filter((u) => u.id < before) : state.uploads;
			return ok({ uploads: rows.slice(0, 10), total: state.uploads.length });
		}
		if (path.endsWith('/documents')) return ok({ files: shared, total: shared.length });
		if (url.includes('/unread')) return ok({ messages: 0 });
		return ok({});
	});
	return state;
}

async function openDocs(page, { phone = false } = {}) {
	await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
	if (phone) {
		await page.locator('#kzc-portal-nav-toggle').click();
	}
	await page.locator('[data-view="docs"]').click();
	await expect(page.locator('#kzc-view h1')).toHaveText(/^(Documents|Dokumente)$/);
}

test.describe('portal Dokumente view', () => {
	test('sent ledger renders rows, badges and bylines — XSS safe', async ({ page }) => {
		await mockPortal(page);
		await openDocs(page);

		const sent = page.locator('#kzc-sent');
		await expect(sent.locator('.kzc-file')).toHaveCount(3);

		const first = sent.locator('.kzc-file').first();
		await expect(first.locator('.kzc-file__name')).toHaveText('scan-<img src=x>.pdf');
		await expect(first.locator('img')).toHaveCount(0); // textContent, never HTML
		await expect(first.locator('.kzc-file__meta')).toContainText('2 KB');
		await expect(first.locator('.kzc-file__meta')).toContainText('You');
		await expect(first.locator('.kzc-badge')).toContainText(/^(Viewed by the office|Von der Kanzlei eingesehen)$/);

		const rows = sent.locator('.kzc-file');
		await expect(rows.nth(1).locator('.kzc-badge')).toContainText(/^(Received|Empfangen)$/);
		await expect(rows.nth(1).locator('.kzc-file__meta')).toContainText('Petra Hansen');
		await expect(rows.nth(2).locator('.kzc-badge')).toContainText(/^(Filed|Abgelegt)$/);
		await expect(rows.nth(2).locator('.kzc-file__meta')).toContainText('e-mail intake');
		await expect(rows.nth(2).locator('.kzc-file__meta')).toContainText('10 B');
	});

	test('sent ledger empty state guides the first upload', async ({ page }) => {
		await mockPortal(page, { uploads: [] });
		await openDocs(page);
		await expect(page.locator('#kzc-sent .kzc-empty')).toBeVisible();
		await expect(page.locator('#kzc-sent .kzc-empty__title')).toHaveText(/^(Nothing sent yet|Noch nichts gesendet)$/);
	});

	test('upload shows an in-flight row, then lands in the sent ledger', async ({ page }) => {
		let release;
		const held = new Promise((r) => (release = r));
		const state = await mockPortal(page, {
			uploads: [],
			onUpload: async (route) => {
				await held;
				state.uploads = [{ id: 42, fileName: 'neue-datei.pdf', size: 4096, createdAt: '2026-12-09T10:00:00+00:00', state: 'neu', duplicate: false, mine: true, by: 'Jonas Hansen' }];
				return route.fulfill({
					status: 201,
					contentType: 'application/json',
					body: JSON.stringify({ success: true, data: { id: 42, duplicate: false } }),
				});
			},
		});
		await openDocs(page);
		await expect(page.locator('#kzc-sent .kzc-empty')).toBeVisible();

		const chooser = page.waitForEvent('filechooser');
		await page.locator('#kzc-up').click();
		await (await chooser).setFiles({ name: 'neue-datei.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });

		// in-flight: filename + indeterminate progressbar, button disabled
		const inflight = page.locator('#kzc-up-inflight .kzc-file');
		await expect(inflight).toBeVisible();
		await expect(inflight.locator('.kzc-file__name')).toHaveText('neue-datei.pdf');
		await expect(inflight.locator('.kzc-progress')).toHaveAttribute('role', 'progressbar');
		await expect(page.locator('#kzc-up')).toBeDisabled();

		release();
		await expect(inflight).toHaveCount(0);
		await expect(page.locator('#kzc-up')).toBeEnabled();
		await expect(page.locator('#kzc-toasts .kzc-toast')).toContainText(/Uploaded\. Thank you!|Hochgeladen\. Danke!/);
		const sent = page.locator('#kzc-sent .kzc-file');
		await expect(sent).toHaveCount(1);
		await expect(sent.locator('.kzc-file__name')).toHaveText('neue-datei.pdf');
		await expect(sent.locator('.kzc-badge')).toContainText(/^(Received|Empfangen)$/);
	});

	test('duplicate uploads get the honest duplicate toast', async ({ page }) => {
		await mockPortal(page, {
			onUpload: (route) => route.fulfill({
				status: 201,
				contentType: 'application/json',
				body: JSON.stringify({ success: true, data: { id: 42, duplicate: true } }),
			}),
		});
		await openDocs(page);
		const chooser = page.waitForEvent('filechooser');
		await page.locator('#kzc-up').click();
		await (await chooser).setFiles({ name: 'dup.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
		await expect(page.locator('#kzc-toasts .kzc-toast')).toContainText(/already has this file|hat diese Datei bereits/);
	});

	test('an upload finishing after a view switch never clobbers the new view', async ({ page }) => {
		let release;
		const held = new Promise((r) => (release = r));
		await mockPortal(page, {
			onUpload: async (route) => {
				await held;
				return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ success: true, data: { id: 42, duplicate: false } }) });
			},
		});
		await openDocs(page);
		const chooser = page.waitForEvent('filechooser');
		await page.locator('#kzc-up').click();
		await (await chooser).setFiles({ name: 'late.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') });
		await expect(page.locator('#kzc-up-inflight .kzc-file')).toBeVisible();

		await page.locator('[data-view="chat"]').click();
		await expect(page.locator('#kzc-view h1')).toHaveText(/^(Chat|Chat)$/);
		release();

		// toast fires, but the chat view stays — no documents paint-over
		await expect(page.locator('#kzc-toasts .kzc-toast')).toContainText(/Uploaded\. Thank you!|Hochgeladen\. Danke!/);
		await expect(page.locator('#kzc-view h1')).toHaveText(/^(Chat|Chat)$/);
		await expect(page.locator('#kzc-sent')).toHaveCount(0);
	});

	test('sent ledger pages older uploads via a keyset cursor', async ({ page }) => {
		const many = Array.from({ length: 25 }, (_, i) => ({
			id: 100 - i, fileName: `file-${i}.pdf`, size: 100 + i,
			createdAt: '2026-12-09T10:00:00+00:00', state: 'neu', duplicate: false,
			mine: true, by: 'Jonas Hansen',
		}));
		await mockPortal(page, { uploads: many });
		await openDocs(page);

		const sent = page.locator('#kzc-sent .kzc-file');
		await expect(sent).toHaveCount(10);
		const moreBtn = page.locator('#kzc-sent-more .kzc-btn');
		await expect(moreBtn).toHaveText(/Show 10 more|Weitere 10 anzeigen/);

		const olderFetch = page.waitForRequest((r) => r.url().includes('/uploads?before=91'));
		await moreBtn.click();
		await olderFetch; // keyset cursor = last rendered id, not an offset

		await expect(sent).toHaveCount(20);
		await expect(moreBtn).toHaveText(/Show 5 more|Weitere 5 anzeigen/);
		await moreBtn.click();
		await expect(sent).toHaveCount(25);
		await expect(sent.last().locator('.kzc-file__name')).toHaveText('file-24.pdf');
		await expect(moreBtn).toHaveCount(0);
	});

	test('shared list reveals its tail without a second request', async ({ page }) => {
		const many = Array.from({ length: 25 }, (_, i) => ({
			id: 500 + i, name: `shared-${i}.pdf`, size: 1000 + i, mtime: i, mime: 'application/pdf',
		}));
		await mockPortal(page, { files: many });
		await openDocs(page);

		const files = page.locator('#kzc-files .kzc-file');
		await expect(files).toHaveCount(10);
		const moreBtn = page.locator('#kzc-files-more .kzc-btn');
		await expect(moreBtn).toHaveText(/Show 10 more|Weitere 10 anzeigen/);
		await moreBtn.click();
		await expect(files).toHaveCount(20);
		await expect(moreBtn).toHaveText(/Show 5 more|Weitere 5 anzeigen/);
		await moreBtn.click();
		await expect(files).toHaveCount(25);
		await expect(files.last().locator('.kzc-file__name')).toHaveText('shared-24.pdf');
		await expect(moreBtn).toHaveCount(0);
	});

	test('short lists never offer a Show more control', async ({ page }) => {
		await mockPortal(page);
		await openDocs(page);
		await expect(page.locator('#kzc-sent .kzc-file')).toHaveCount(3);
		await expect(page.locator('#kzc-sent-more .kzc-btn')).toHaveCount(0);
		await expect(page.locator('#kzc-files .kzc-file')).toHaveCount(1);
		await expect(page.locator('#kzc-files-more .kzc-btn')).toHaveCount(0);
	});

	test('docs view stays readable at phone width', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 800 });
		await mockPortal(page);
		await openDocs(page, { phone: true });
		await expect(page.locator('#kzc-sent .kzc-file')).toHaveCount(3);
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
		expect(overflow).toBeLessThanOrEqual(1);
	});
});
