// @ts-check
/**
 * Composer paint layer — the draft must look like the message it becomes.
 * Whitelisted markers (*b*, _i_, `code`, bare URLs, task:N) style inline in
 * the paint mirror while the textarea keeps the plain source; markers stay
 * visible but muted (editable structure, Typora-style). Sends round-trip
 * to the same rendered HTML the paint showed.
 */
const { test, expect } = require('@playwright/test');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const BASE = (process.env.NC_BASE_URL || 'http://localhost:8081').replace(/\/$/, '');
const authed = hasCreds();

async function mkApi(request) {
	const { username, password } = creds();
	const auth = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
	return (method, u, data) => request.fetch(`${BASE}${APP}${u}`, {
		method, data, headers: { Authorization: auth },
	}).then(async (r) => {
		const body = await r.text();
		return body ? JSON.parse(body) : { success: r.ok };
	});
}

test.describe('composer paint layer', () => {
	let api;
	let org;

	test.beforeEach(async ({ request, page }) => {
		test.skip(!authed, 'no creds');
		api = await mkApi(request);
		const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
		org = (await api('POST', '/api/portal/orgs', { name: `Paint Mandat ${tag}`, ref: `PT-${tag}`, kind: 'company' })).data.org;
		const seed = (await api('POST', `/api/portal/orgs/${org.id}/messages`, { body: `seed-${tag}`, clientUuid: crypto.randomUUID() })).data;
		expect(seed.message.id).toBeGreaterThan(0);
		await login(page, creds());
	});

	test.afterEach(async () => {
		if (org) await api('POST', `/api/portal/orgs/${org.id}/offboard`, {});
	});

	async function openConv(page) {
		await page.goto(`${APP}/?view=inbox&org=${org.id}`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-cm').waitFor({ state: 'visible', timeout: 20000 });
	}

	test('draft paints every whitelisted marker; source stays plain', async ({ page }) => {
		const src = 'Bitte *wichtig* und _dringend_ `roh` https://beispiel.de/x task:42';
		await openConv(page);
		const cm = page.locator('#kzc-cm');
		const paint = page.locator('.kzc-cm-paint');
		await expect(paint).toHaveCount(1);
		await expect(paint).toHaveAttribute('aria-hidden', 'true');

		await cm.fill(src);
		await expect(paint.locator('.kzc-cm-b')).toHaveText('wichtig');
		await expect(paint.locator('.kzc-cm-i')).toHaveText('dringend');
		await expect(paint.locator('.kzc-cm-code')).toHaveText('roh');
		await expect(paint.locator('.kzc-cm-url')).toHaveText('https://beispiel.de/x');
		await expect(paint.locator('.kzc-cm-chip')).toHaveText('task:42');
		await expect(paint.locator('.kzc-cm-mark')).toHaveCount(6); // 2 per marker pair
		await expect(cm).toHaveValue(src); // source untouched — server contract intact

		// markers muted vs. content ink; textarea ink transparent, caret visible
		const m = await page.evaluate(() => {
			const mark = document.querySelector('.kzc-cm-paint .kzc-cm-mark');
			const strong = document.querySelector('.kzc-cm-paint .kzc-cm-b');
			const ta = document.getElementById('kzc-cm');
			return {
				mark: getComputedStyle(mark).color,
				body: getComputedStyle(strong).color,
				ink: getComputedStyle(ta).color,
				caret: getComputedStyle(ta).caretColor,
			};
		});
		expect(m.mark).not.toBe(m.body);
		expect(m.ink).toBe('rgba(0, 0, 0, 0)');
		expect(m.caret).not.toBe('rgba(0, 0, 0, 0)');
	});

	test('toolbar wrap paints immediately; send renders the same strong', async ({ page }) => {
		await openConv(page);
		const cm = page.locator('#kzc-cm');
		await cm.fill('Bitte genau pruefen');
		await page.evaluate(() => {
			const ta = document.getElementById('kzc-cm');
			ta.focus();
			ta.setSelectionRange(6, 11); // "genau"
		});
		await page.locator('.kzc-fmt__btn[data-fmt="bold"]').click();
		await expect(cm).toHaveValue('Bitte *genau* pruefen');
		await expect(page.locator('.kzc-cm-paint .kzc-cm-b')).toHaveText('genau');

		await cm.press('Enter');
		await expect(page.locator('.kzc-msg__body strong')).toHaveText('genau', { timeout: 15000 });
		// paint clears with the sent draft (only the trailing ZWSP remains)
		expect(await page.locator('.kzc-cm-paint').textContent()).toBe('\u200b');
		await expect(cm).toHaveValue('');
	});

	test('unclosed markers stay literal — paint never lies about the output', async ({ page }) => {
		await openConv(page);
		const cm = page.locator('#kzc-cm');
		await cm.fill('nur *halb fertig');
		// server renders "*halb" literally → paint must show no styled run
		await expect(page.locator('.kzc-cm-paint .kzc-cm-b')).toHaveCount(0);
		const txt = await page.locator('.kzc-cm-paint').textContent();
		expect(txt).toContain('*halb');
	});

	test('paint scroll stays locked to the textarea', async ({ page }) => {
		await openConv(page);
		const cm = page.locator('#kzc-cm');
		await cm.fill(Array.from({ length: 10 }, (_, i) => `zeile *${i}*`).join('\n'));
		await cm.evaluate((el) => { el.scrollTop = el.scrollHeight; });
		await page.waitForTimeout(150); // scroll event → paint sync
		const s = await page.evaluate(() => {
			const ta = document.getElementById('kzc-cm');
			const paint = document.querySelector('.kzc-cm-paint');
			return { ta: ta.scrollTop, paint: paint.scrollTop, dsh: Math.abs(ta.scrollHeight - paint.scrollHeight) };
		});
		expect(Math.abs(s.ta - s.paint)).toBeLessThanOrEqual(1);
		expect(s.dsh).toBeLessThanOrEqual(2); // scrollHeight parity → wrap parity
	});

	test('selecting the draft does not reveal a second copy, and italic stays upright', async ({ page }) => {
		await openConv(page);
		const cm = page.locator('#kzc-cm');
		await cm.fill('Bitte _dringend_ und *wichtig* pruefen');
		await page.evaluate(() => {
			const ta = document.getElementById('kzc-cm');
			ta.focus();
			ta.setSelectionRange(0, ta.value.length);
		});
		const m = await page.evaluate(() => {
			const ta = document.getElementById('kzc-cm');
			const sel = getComputedStyle(ta, '::selection');
			const italic = getComputedStyle(document.querySelector('.kzc-cm-paint .kzc-cm-i'));
			const bold = getComputedStyle(document.querySelector('.kzc-cm-paint .kzc-cm-b'));
			return {
				sel: sel.color,
				italic: italic.fontStyle,
				bold: bold.fontWeight,
			};
		});
		expect(m.sel).toBe('rgba(0, 0, 0, 0)');
		expect(m.italic).toBe('normal');
		const weight = m.bold === 'normal' ? 400 : Number(m.bold);
		expect(weight).toBeLessThan(600);
	});

	test('sent italic is italic in the bubble ink, not Nextcloud grey', async ({ page }) => {
		await openConv(page);
		const cm = page.locator('#kzc-cm');
		await cm.fill('Bitte _dringend_ pruefen');
		await cm.press('Enter');
		const em = page.locator('.kzc-msg__body em', { hasText: 'dringend' }).last();
		await expect(em).toBeVisible({ timeout: 15000 });
		const s = await em.evaluate((el) => {
			const cs = getComputedStyle(el);
			const body = getComputedStyle(el.closest('.kzc-msg'));
			return { style: cs.fontStyle, em: cs.color, bubble: body.color };
		});
		expect(s.style).toBe('italic');
		expect(s.em).toBe(s.bubble);
	});

	test('a sent attachment link stays in the app and downloads the file', async ({ page, request }) => {
		const docs = await api('GET', `/api/portal/orgs/${org.id}/documents`);
		expect(docs.success, JSON.stringify(docs)).toBeTruthy();
		const { username, password } = creds();
		const auth = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
		const up = await request.fetch(`${BASE}${APP}/api/portal/orgs/${org.id}/chat-upload`, {
			method: 'POST',
			headers: { Authorization: auth },
			multipart: {
				file: { name: 'Notiz 2026.txt', mimeType: 'text/plain', buffer: Buffer.from('hello attachment') },
			},
		});
		const upBody = await up.json();
		expect(up.ok(), JSON.stringify({ up: upBody, docs })).toBeTruthy();
		const posted = await api('POST', `/api/portal/orgs/${org.id}/messages`, {
			body: 'Datei dabei',
			uploadId: upBody.data.id,
			clientUuid: crypto.randomUUID(),
		});
		expect(posted.data.message.id).toBeGreaterThan(0);
		await openConv(page);
		const link = page.locator('.kzc-msg__attach').last();
		await expect(link).toBeVisible({ timeout: 15000 });
		const href = await link.getAttribute('href');
		expect(href).toContain('/apps/kanzleicheck/api/portal/orgs/');
		expect(href.startsWith('/api/')).toBeFalsy();
		const dl = await page.request.get(href);
		expect(dl.status(), (await dl.text()).slice(0, 400)).toBe(200);
		const cd = dl.headers()['content-disposition'] || '';
		expect(cd).toContain('filename="Notiz 2026.txt"');
		expect(cd).not.toContain('filename="Notiz%20');
		expect((await dl.body()).toString()).toBe('hello attachment');
	});

	test('reply chip + sent quote render the preview formatted, not raw markers', async ({ page }) => {
		const tag = `${Date.now().toString(36)}`;
		await api('POST', `/api/portal/orgs/${org.id}/messages`, { body: `*wichtig${tag}* und _dringend_`, clientUuid: crypto.randomUUID() });
		await openConv(page);
		const row = page.locator('.kzc-msg').filter({ hasText: `wichtig${tag}` }).first();
		await row.locator('.kzc-msg__reply').click();
		const chipTxt = page.locator('#kzc-replyto .kzc-replyto__text');
		await expect(chipTxt.locator('strong')).toHaveText(`wichtig${tag}`);
		await expect(chipTxt.locator('em')).toHaveText('dringend');
		await expect(chipTxt).not.toContainText('*');
		// send the reply → its quote must render formatted too
		await page.locator('#kzc-cm').fill('ok');
		await page.locator('#kzc-cm').press('Enter');
		const quote = page.locator('.kzc-msg .kzc-msg__quote', { hasText: `wichtig${tag}` }).last();
		await expect(quote.locator('strong')).toHaveText(`wichtig${tag}`);
		await expect(quote).not.toContainText('*');
	});
});
