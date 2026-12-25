// @ts-check
/**
 * Questionnaire workflow end-to-end — covers the full A–D round:
 * staff-side template preview expander (D), the on-page Send questionnaire
 * dialog (C), send idempotency (resend dedupes to one open form), and the
 * client portal To-do card showing the real template name instead of the
 * hardcoded literal (B). Notification on send (A) is proven at the
 * integration layer (FormSendFlowTest) — the e2e side asserts the visible
 * workflow surface.
 *
 * Self-provisioning with an owned fixture chain (unique ref/email/tag per
 * run) — no shared rows, no collisions on the farm. Teardown deletes the
 * whole chain.
 */
const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createHash } = require('crypto');
const { login, hasCreds, creds, BASE } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const OUT = path.resolve(__dirname, '../../../../.cursor/atlas-farm-v3/artifacts/kanzleicheck/craft/web');
const COMPOSE_ROOT = path.resolve(__dirname, '../../..');
const authed = hasCreds();
fs.mkdirSync(OUT, { recursive: true });

const TAG = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const REF = 'FORMS-E2E-' + TAG;
const ORG_NAME = 'Forms E2E ' + TAG;
const CLIENT_EMAIL = `forms-e2e-${TAG}@t.invalid`;
const TPL_NAME = 'FormsE2E Tpl ' + TAG;
const FIELD_LABEL = 'Umsatz ' + TAG;
let orgId = 0;
let identityId = 0;
let tplId = 0;
let formId = 0;
let apprDavUrl = '';

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	if (r.status !== 0) {
		throw new Error(`db() failed rc=${r.status}: ${(r.stderr || '').trim()}`);
	}
	return (r.stdout || '').trim();
}

async function readOtp(email, tries = 30) {
	const sha = createHash('sha256').update(email).digest('hex');
	for (let i = 0; i < tries; i++) {
		const code = db("SELECT JSON_UNQUOTE(JSON_EXTRACT(params_json,'$.code')) " +
			`FROM oc_kzc_mail_outbox WHERE kind='otp' AND to_hash='${sha}' ` +
			'AND discard=0 ORDER BY id DESC LIMIT 1;').split('\n').pop().trim();
		if (/^\d{6}$/.test(code)) return code;
		await new Promise((r) => setTimeout(r, 500));
	}
	throw new Error(`no OTP in mail outbox for ${email}`);
}

function staffAuthHeader() {
	const { username, password } = creds();
	return 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
}


/* Combobox org pick inside an ask() dialog (initPicker single mode). */
async function pickOrgInDialog(page, dlg, inputId, name) {
	const inp = dlg.locator(`#${inputId}`);
	await inp.click();
	await inp.fill(name); // typeahead narrows the roster to the seeded org
	const list = dlg.locator(`#${inputId}-results`);
	await list.waitFor({ state: 'visible' });
	await list.locator('li[role="option"]', { hasText: name }).first().click();
}

test.describe('questionnaires — staff send, preview, client todo', () => {
	test.beforeAll(() => {
		db(`DELETE FROM oc_kzc_member WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}');
DELETE FROM oc_kzc_notify WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}');
DELETE FROM oc_kzc_form WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='${REF}');
DELETE FROM oc_kzc_org WHERE ref='${REF}';
DELETE FROM oc_kzc_identity WHERE email='${CLIENT_EMAIL}';
DELETE FROM oc_kzc_otp WHERE email='${CLIENT_EMAIL}';
DELETE FROM oc_kzc_form_tpl WHERE name='${TPL_NAME}';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('${ORG_NAME}','${REF}','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_identity (email,display_name,status,locale,created_at) VALUES ('${CLIENT_EMAIL}','Forms E2E ${TAG}','active','de',NOW());
INSERT INTO oc_kzc_member (identity_id,org_id,role,created_at,created_by) SELECT i.id,o.id,'member',NOW(),'system:test' FROM oc_kzc_identity i, oc_kzc_org o WHERE i.email='${CLIENT_EMAIL}' AND o.ref='${REF}';
INSERT INTO oc_kzc_form_tpl (name,fields_json,created_by,created_at) VALUES ('${TPL_NAME}','[{"key":"umsatz","type":"number","label":"${FIELD_LABEL}","required":true},{"key":"notiz","type":"long_text","label":"Notiz","required":false}]','system:test',NOW());`);
		orgId = parseInt(db(`SELECT id FROM oc_kzc_org WHERE ref='${REF}'`), 10);
		identityId = parseInt(db(`SELECT id FROM oc_kzc_identity WHERE email='${CLIENT_EMAIL}'`), 10);
		tplId = parseInt(db(`SELECT id FROM oc_kzc_form_tpl WHERE name='${TPL_NAME}'`), 10);
		test.skip(!(orgId > 0 && identityId > 0 && tplId > 0), 'seed failed');
	});

	test.afterAll(async ({ request }) => {
		if (orgId > 0) {
			db(`DELETE FROM oc_kzc_req_item WHERE req_id IN (SELECT id FROM oc_kzc_req WHERE org_id=${orgId});
DELETE FROM oc_kzc_req WHERE org_id=${orgId};
DELETE FROM oc_kzc_approval WHERE org_id=${orgId};
DELETE FROM oc_kzc_task WHERE org_id=${orgId};
DELETE FROM oc_kzc_ulink WHERE org_id=${orgId};
DELETE FROM oc_kzc_intake WHERE org_id=${orgId};
DELETE FROM oc_kzc_form_ans WHERE form_id IN (SELECT id FROM oc_kzc_form WHERE org_id=${orgId});
DELETE FROM oc_kzc_form WHERE org_id=${orgId};
DELETE FROM oc_kzc_notify WHERE org_id=${orgId};
DELETE FROM oc_kzc_member WHERE org_id=${orgId};
DELETE FROM oc_kzc_mail_outbox WHERE idem_key LIKE 'notice:%:${orgId}:%';
DELETE FROM oc_kzc_org WHERE id=${orgId};`);
		}
		// sweep the fixture template plus any duplicate copies a failed run
		// left behind (copies share the TPL_NAME prefix, unique per run).
		if (tplId > 0) db(`DELETE FROM oc_kzc_form_tpl WHERE id=${tplId} OR name LIKE '${TPL_NAME} %'`);
		if (apprDavUrl) {
			try {
				const { username, password } = creds();
				await request.delete(apprDavUrl, { headers: { Authorization: 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64') } });
			} catch { /* file teardown is best-effort */ }
		}
		if (identityId > 0) {
			db(`DELETE FROM oc_kzc_otp WHERE email='${CLIENT_EMAIL}';
DELETE FROM oc_kzc_mail_outbox WHERE idem_key LIKE '%:${identityId}:%' AND kind='notice';
DELETE FROM oc_kzc_identity WHERE id=${identityId};`);
		}
	});

	test('staff: preview expands, dialog send creates the form, resend dedupes', async ({ page }) => {
		test.skip(!authed, 'no creds');
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		await login(page, creds());
		await page.goto(`${APP}/?view=forms`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body .kzc-list-head').first().waitFor({ state: 'visible', timeout: 20000 });

		// D — chevron disclosure: the whole row head (chevron + name + field
		// count) is one toggle button; expanding reveals the seeded field
		// labels (fixture data, locale-safe).
		const tgBtn = page.locator('.kzc-tpl-toggle', { hasText: TPL_NAME });
		await expect(tgBtn).toBeVisible();
		await expect(tgBtn).toHaveAttribute('aria-expanded', 'false');
		await tgBtn.click();
		const pv = page.locator(`#kzc-tplpv-${tplId}`);
		await expect(pv).toBeVisible();
		await expect(pv).toContainText(FIELD_LABEL);
		await expect(pv).toContainText('Notiz');
		await expect(tgBtn).toHaveAttribute('aria-expanded', 'true');
		// collapse again — toggles cleanly
		await tgBtn.click();
		await expect(pv).toBeHidden();

		// C — send from this page: primary page action opens the dialog with
		// both pickers.
		await page.locator('#kzc-page-actions .kzc-btn--primary').click();
		const dlg = page.locator('dialog.kzc-dialog');
		await expect(dlg).toBeVisible();
		await expect(dlg.locator('#fd-tplId')).toBeVisible();
		await expect(dlg.locator('#fd-orgId')).toBeVisible();
		await dlg.locator('#fd-tplId').selectOption(String(tplId));
		await pickOrgInDialog(page, dlg, 'fd-orgId', ORG_NAME);
		const postResp = page.waitForResponse((r) => r.url().includes('/api/portal/forms') && r.request().method() === 'POST');
		await dlg.locator('button[value="ok"]').click();
		const resp = await postResp;
		expect(resp.status(), `send rc=${resp.status()}`).toBe(201);
		const body = await resp.json();
		formId = body?.data?.form?.id ?? 0;
		expect(formId).toBeGreaterThan(0);
		expect(body?.data?.existing).toBe(false);

		// Sent table now shows the org + template name (readability fix).
		const sentRow = page.locator('#kzc-body table tbody tr', { hasText: ORG_NAME });
		await expect(sentRow).toBeVisible({ timeout: 15000 });
		await expect(sentRow).toContainText(TPL_NAME);
		// open state → Remind icon button exists on the row (aria-label named)
		await expect(sentRow.locator('button[aria-label="Remind"], button[aria-label="Erinnern"]')).toBeVisible();
		// open state → no View action: answers are all "—" until the client submits
		await expect(sentRow.locator('button[data-kzc-action="view-form"]')).toHaveCount(0);

		// resend through the same dialog → dedupe: same form id, existing flag,
		// still exactly one open row in the DB.
		await page.locator('#kzc-page-actions .kzc-btn--primary').click();
		const dlg2 = page.locator('dialog.kzc-dialog');
		await dlg2.locator('#fd-tplId').selectOption(String(tplId));
		await pickOrgInDialog(page, dlg2, 'fd-orgId', ORG_NAME);
		const postResp2 = page.waitForResponse((r) => r.url().includes('/api/portal/forms') && r.request().method() === 'POST');
		await dlg2.locator('button[value="ok"]').click();
		const resp2 = await postResp2;
		expect(resp2.status()).toBe(200);
		const body2 = await resp2.json();
		expect(body2?.data?.form?.id).toBe(formId);
		expect(body2?.data?.existing).toBe(true);
		expect(parseInt(db(`SELECT COUNT(*) FROM oc_kzc_form WHERE org_id=${orgId} AND tpl_id=${tplId} AND state='open'`), 10)).toBe(1);

		await page.screenshot({ path: path.join(OUT, 'forms-workflow.png'), fullPage: false });
		expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
	});

	test('staff: sent list uses the §3.11 pager — total, size select, numbered pages', async ({ page }) => {
		test.skip(!authed, 'no creds');
		// push the cross-org sent list well past one default page (25)
		const vals = Array.from({ length: 55 }, () => `(${orgId},${tplId},'submitted','portal:${TAG}',NOW(),NOW())`).join(',');
		db(`INSERT INTO oc_kzc_form (org_id,tpl_id,state,submitted_by,submitted_at,created_at) VALUES ${vals};`);
		const total = parseInt(db('SELECT COUNT(*) FROM oc_kzc_form'), 10);
		expect(total).toBeGreaterThan(50);

		await login(page, creds());
		await page.goto(`${APP}/?view=forms`, { waitUntil: 'domcontentloaded' });
		const rows = page.locator('#kzc-forms-table tbody tr');
		const pager = page.locator('.kzc-table-pager');
		await expect(rows).toHaveCount(25, { timeout: 20000 });
		// other suites insert forms concurrently — point-in-time equality races;
		// retry the whole compare until pager and DB momentarily coincide
		await expect(async () => {
			const fresh = parseInt(db('SELECT COUNT(*) FROM oc_kzc_form'), 10);
			await expect(pager.locator('[data-pager-total]')).toHaveText(`Total ${fresh}`);
		}).toPass({ timeout: 15000 });
		// numbered pages: current is text, neighbours are links; prev disabled
		await expect(pager.locator('.kzc-table-pager__page.is-current')).toHaveText('1');
		await expect(pager.locator('.kzc-table-pager__step').first()).toHaveAttribute('aria-disabled', 'true');
		// page 2 replaces the slice and lands in the URL
		await pager.locator('a.kzc-table-pager__page[data-page="2"]').click();
		await expect(pager.locator('.kzc-table-pager__page.is-current')).toHaveText('2', { timeout: 10000 });
		await expect(page).toHaveURL(/f_page=2/);
		await expect(rows).toHaveCount(Math.min(25, total - 25));
		// per-page select applies a new size and returns to page 1
		await pager.locator('select[name="f_per_page"]').selectOption('50');
		await expect(rows).toHaveCount(Math.min(50, total), { timeout: 10000 });
		await expect(pager.locator('.kzc-table-pager__page.is-current')).toHaveText('1');
		await expect(page).toHaveURL(/f_per_page=50/);
		// deep link restores the page on a fresh load
		await page.goto(`${APP}/?view=forms&f_page=2&f_per_page=50`, { waitUntil: 'domcontentloaded' });
		await expect(pager.locator('.kzc-table-pager__page.is-current')).toHaveText('2', { timeout: 10000 });
		await expect(rows).toHaveCount(Math.min(50, Math.max(0, total - 50)));
	});

	test('staff: sent list sorts remotely — §3.20 header, wire params, page resets', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		// land deep in the list first — a sort click must reset to page 1
		await page.goto(`${APP}/?view=forms&f_page=2`, { waitUntil: 'domcontentloaded' });
		const clientTh = page.locator('#kzc-forms-table thead th', { hasText: 'Client' });
		const clientBtn = clientTh.locator('button.kzc-sort');
		await clientBtn.waitFor({ state: 'visible', timeout: 20000 });
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/portal/forms') && r.url().includes('sort=client') && r.url().includes('dir=asc') && r.url().includes('offset=0'), { timeout: 15000 }),
			clientBtn.click(),
		]);
		await expect(clientTh).toHaveAttribute('aria-sort', 'ascending');
		await expect(page).toHaveURL(/f_sort=client/);
		// page 1 is the canonical URL — the pager drops the param, never f_page=2
		expect(page.url()).not.toMatch(/f_page=[2-9]/);
		// second click flips direction over the wire — the th button persists
		// (only tbody repaints), so the same node takes the click
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/portal/forms') && r.url().includes('dir=desc'), { timeout: 15000 }),
			clientBtn.click(),
		]);
		await expect(clientTh).toHaveAttribute('aria-sort', 'descending');
		// deep link restores the sorted state on a fresh render
		await page.goto(`${APP}/?view=forms&f_sort=submitted&f_dir=asc`, { waitUntil: 'domcontentloaded' });
		const subTh = page.locator('#kzc-forms-table thead th', { hasText: 'Submitted' });
		await expect(subTh).toHaveAttribute('aria-sort', 'ascending', { timeout: 20000 });
	});

	test('staff: template row actions — contextual send, locked edit, duplicate — no delete anywhere', async ({ page, request }) => {
		test.skip(!authed, 'no creds');
		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		// Guarantee the fixture template is in-use (a prior leg's send or this
		// one — deduped either way) so the delete guard is deterministic.
		const send = await request.post(`${APP}/api/portal/forms`, {
			data: { orgId, tplId },
			headers: { Authorization: staffAuthHeader() },
		});
		expect([200, 201], `send rc=${send.status()}`).toContain(send.status());
		formId = formId || ((await send.json())?.data?.form?.id ?? 0);

		await login(page, creds());
		await page.goto(`${APP}/?view=forms`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-body .kzc-list-head').first().waitFor({ state: 'visible', timeout: 20000 });

		// The fixture row's actions slot carries 4 icon buttons: Send (staff),
		// Edit/Duplicate/Delete (admin) — aria-labelled, never text-only icons.
		// Exact name match — the duplicated row's "<name> (copy)" label is a
		// superstring and would otherwise resolve trow to two elements.
		const nameRe = new RegExp('^' + TPL_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$');
		const trow = page.locator('#kzc-body .kzc-dev', { has: page.locator('.kzc-tpl-toggle__name', { hasText: nameRe }) });
		await expect(trow).toBeVisible();
		const sendBtn = trow.locator('button[aria-label="Send questionnaire"], button[aria-label="Fragebogen senden"]');
		const editBtn = trow.locator('button[aria-label="Edit"], button[aria-label="Bearbeiten"]');
		const dupBtn = trow.locator('button[aria-label="Duplicate"], button[aria-label="Duplizieren"]');
		await expect(sendBtn).toBeVisible();
		await expect(editBtn).toBeVisible();
		await expect(dupBtn).toBeVisible();
		// no delete anywhere — templates are never deletable (decision 20261202)
		await expect(trow.locator('button[aria-label="Delete"], button[aria-label="Löschen"]')).toHaveCount(0);
		// send is the primary (blue) row action
		await expect(sendBtn).toHaveClass(/kzc-btn--primary/);

		// Contextual Send — the dialog offers only the client picker (the
		// template is implied by the row), then dedupes to the open form.
		await sendBtn.click();
		let dlg = page.locator('dialog.kzc-dialog');
		await expect(dlg).toBeVisible();
		await expect(dlg.locator('#fd-orgId')).toBeVisible();
		await expect(dlg.locator('#fd-tplId')).toHaveCount(0);
		await pickOrgInDialog(page, dlg, 'fd-orgId', ORG_NAME);
		const postResp = page.waitForResponse((r) => r.url().includes('/api/portal/forms') && r.request().method() === 'POST');
		await dlg.locator('button[value="ok"]').click();
		const sresp = await postResp;
		expect(sresp.status()).toBe(200); // already open → dedupe, not a duplicate
		expect((await sresp.json())?.data?.form?.id).toBe(formId);
		await page.locator('#kzc-body table tbody tr').first().waitFor({ state: 'visible', timeout: 15000 });

		// Edit — prefilled name + one builder row per schema field; the list is
		// read-only (schema froze on first send) with the visible lock hint.
		await trow.locator('button[aria-label="Edit"], button[aria-label="Bearbeiten"]').click();
		dlg = page.locator('dialog.kzc-dialog');
		await expect(dlg.locator('#kzc-tb-name')).toHaveValue(TPL_NAME);
		await expect(dlg.locator('.kzc-fieldrow')).toHaveCount(2);
		await expect(dlg.locator('.kzc-fieldrow__label').first()).toBeDisabled();
		await expect(dlg.locator('.kzc-fieldrow__label').first()).toHaveValue(FIELD_LABEL);
		await expect(dlg.locator('.kzc-fieldlist__add')).toBeHidden();
		await expect(dlg.locator('.kzc-field__hint')).toBeVisible();
		await dlg.locator('button[value=""]').first().click(); // cancel, no mutation

		// Duplicate — prefilled "<name> (copy)" with the schema's field rows.
		// Builder validation: clearing a label vetoes close with a row error;
		// Add-field + auto-key derivation are exercised, then submit → 201.
		await dupBtn.click();
		dlg = page.locator('dialog.kzc-dialog');
		const dupName = await dlg.locator('#kzc-tb-name').inputValue();
		expect(dupName).toMatch(/\(copy\)|\(Kopie\)/);
		await expect(dlg.locator('.kzc-fieldrow')).toHaveCount(2);
		// validation veto: empty label keeps the dialog open with a row error
		const firstLabel = dlg.locator('.kzc-fieldrow__label').first();
		await firstLabel.fill('');
		await dlg.locator('button[value="ok"]').click();
		await expect(dlg).toBeVisible();
		await expect(dlg.locator('.kzc-fieldrow__err').first()).toBeVisible();
		await firstLabel.fill(FIELD_LABEL);
		// Add field → new focused row; label auto-slugs the advanced key
		await dlg.locator('.kzc-fieldlist__add').click();
		await expect(dlg.locator('.kzc-fieldrow')).toHaveCount(3);
		const newRow = dlg.locator('.kzc-fieldrow').nth(2);
		await expect(newRow.locator('.kzc-fieldrow__label')).toBeFocused();
		await newRow.locator('.kzc-fieldrow__label').fill('Zusätzliches Feld für Öl & Gas');
		await newRow.locator('.kzc-fieldrow__adv summary').click();
		await expect(newRow.locator('.kzc-fieldrow__key')).toHaveValue('zusaetzliches_feld_fuer_oel_gas');
		const createResp = page.waitForResponse((r) => r.url().includes('/api/portal/form-templates') && r.request().method() === 'POST');
		await dlg.locator('button[value="ok"]').click();
		expect((await createResp).status()).toBe(201);
		const dupRow = page.locator('#kzc-body .kzc-dev', { has: page.locator('.kzc-tpl-toggle', { hasText: dupName }) });
		await expect(dupRow).toBeVisible({ timeout: 15000 });
		// the created template carries the third field (schema round-trip)
		const dupId = parseInt(db(`SELECT id FROM oc_kzc_form_tpl WHERE name='${dupName.replace(/'/g, "''")}'`), 10);
		expect(dupId).toBeGreaterThan(0);
		expect(parseInt(db(`SELECT COUNT(*) FROM oc_kzc_form_tpl WHERE id=${dupId} AND JSON_LENGTH(fields_json)=3`), 10)).toBe(1);

		expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
	});

	test('portal: todo card carries the template name', async ({ page, request }) => {
		test.skip(!authed, 'no creds');
		// self-sufficient regardless of test order: guarantee an open form
		if (formId === 0) {
			const r = await request.post(`${APP}/api/portal/forms`, {
				data: { orgId, tplId },
				headers: { Authorization: staffAuthHeader() },
			});
			expect(r.status(), `send rc=${r.status()}`).toBe(201);
			formId = (await r.json())?.data?.form?.id ?? 0;
		}
		expect(formId).toBeGreaterThan(0);

		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));

		// OTP-cap hygiene (per-email 5/h) before the fixed-identity login.
		db(`DELETE FROM oc_kzc_otp WHERE email='${CLIENT_EMAIL}';`);

		await page.goto(`${APP}/portal/login`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-send-form').waitFor({ state: 'visible', timeout: 15000 });
		await page.locator('#kzc-email').fill(CLIENT_EMAIL);
		await page.locator('#kzc-send-btn').click();
		await page.locator('#kzc-verify-form').waitFor({ state: 'visible', timeout: 15000 });
		await page.locator('#kzc-code').fill(await readOtp(CLIENT_EMAIL));
		await page.waitForURL('**/apps/kanzleicheck/portal**', { timeout: 20000 });

		const pick = page.locator('.kzc-orgpick__btn', { hasText: ORG_NAME });
		// portal lands on Chat; the consolidated to-do stack lives on Home
		await page.locator('.kzc-nav__link[data-view="start"]').waitFor({ state: 'visible', timeout: 15000 });
		if (await pick.count()) {
			await pick.first().click();
		}
		await page.locator('.kzc-nav__link[data-view="start"]').click();
		await page.locator('#kzc-start .kzc-table-wrap').first().waitFor({ state: 'visible', timeout: 15000 });

		// B — the todo card must show the real template name, not the
		// hardcoded 'Formular' literal.
		const card = page.locator('#kzc-start tr', { hasText: TPL_NAME });
		await expect(card.first()).toBeVisible({ timeout: 15000 });
		expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
	});

	test('portal: answers autosave twice, multi-choice round-trip, Done read-back', async ({ page, request }) => {
		test.skip(!authed, 'no creds');
		// A multi_choice template + open form for the fixture org (seeded here
		// so the test is independent of test order).
		const tpl2Name = `${TPL_NAME} Multi`;
		db(`INSERT INTO oc_kzc_form_tpl (name,fields_json,created_by,created_at) VALUES ('${tpl2Name}','[{"key":"themen","type":"multi_choice","label":"Themen","required":true,"options":["Alpha","Beta","Gamma"]}]','system:test',NOW());`);
		const tpl2Id = parseInt(db(`SELECT id FROM oc_kzc_form_tpl WHERE name='${tpl2Name}'`), 10);
		expect(tpl2Id).toBeGreaterThan(0);
		const r2 = await request.post(`${APP}/api/portal/forms`, {
			data: { orgId, tplId: tpl2Id },
			headers: { Authorization: staffAuthHeader() },
		});
		expect([200, 201]).toContain(r2.status());
		const multiFormId = (await r2.json())?.data?.form?.id ?? 0;
		expect(multiFormId).toBeGreaterThan(0);
		if (formId === 0) {
			const r1 = await request.post(`${APP}/api/portal/forms`, {
				data: { orgId, tplId },
				headers: { Authorization: staffAuthHeader() },
			});
			formId = (await r1.json())?.data?.form?.id ?? 0;
			expect(formId).toBeGreaterThan(0);
		}

		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		db(`DELETE FROM oc_kzc_otp WHERE email='${CLIENT_EMAIL}';`);
		await page.goto(`${APP}/portal/login`, { waitUntil: 'domcontentloaded' });
		await page.locator('#kzc-send-form').waitFor({ state: 'visible', timeout: 15000 });
		await page.locator('#kzc-email').fill(CLIENT_EMAIL);
		await page.locator('#kzc-send-btn').click();
		await page.locator('#kzc-verify-form').waitFor({ state: 'visible', timeout: 15000 });
		await page.locator('#kzc-code').fill(await readOtp(CLIENT_EMAIL));
		await page.waitForURL('**/apps/kanzleicheck/portal**', { timeout: 20000 });
		const pick = page.locator('.kzc-orgpick__btn', { hasText: ORG_NAME });
		// portal lands on Chat; the consolidated to-do stack lives on Home
		await page.locator('.kzc-nav__link[data-view="start"]').waitFor({ state: 'visible', timeout: 15000 });
		if (await pick.count()) {
			await pick.first().click();
		}
		await page.locator('.kzc-nav__link[data-view="start"]').click();
		await page.locator('#kzc-start .kzc-table-wrap').first().waitFor({ state: 'visible', timeout: 15000 });

		// A — number field: submit without the required value marks the field;
		// then save the SAME field twice — the second write must succeed with
		// the fresh revision, not 409 CONFLICT (stale-revision regression).
		const numCard = page.locator('#kzc-start tr', { hasText: TPL_NAME }).filter({ has: page.locator('button[data-kzc-action="open"]') }).filter({ hasNotText: 'Multi' }).first();
		await numCard.locator('button[data-kzc-action="open"]').click();
		await page.locator('.kzc-field input').first().waitFor({ state: 'visible', timeout: 15000 });
		await page.locator('button[data-kzc-action="submit"]').click();
		await expect(page.locator('.kzc-field-error', { hasText: /Required|Pflichtfeld/ }).first()).toBeVisible();
		const umsatz = page.locator('.kzc-field input[type="number"]');
		const put1 = page.waitForResponse((r) => r.url().includes('/answers') && r.request().method() === 'PUT');
		await umsatz.fill('100'); await umsatz.blur();
		expect((await (await put1).json())?.success, 'first save').toBe(true);
		const put2 = page.waitForResponse((r) => r.url().includes('/answers') && r.request().method() === 'PUT');
		await umsatz.fill('200'); await umsatz.blur();
		expect((await (await put2).json())?.success, 'second save must not conflict').toBe(true);
		await page.locator('button[data-kzc-action="back"]').click();
		await page.locator('#kzc-start .kzc-table-wrap').first().waitFor({ state: 'visible', timeout: 15000 });

		// B — multi-choice renders as a checkbox group and round-trips the
		// comma-joined wire format the server validates.
		const multiCard = page.locator('#kzc-start tr', { hasText: tpl2Name }).first();
		await multiCard.locator('button[data-kzc-action="open"]').click();
		const cbs = page.locator('.kzc-checkgroup input[type="checkbox"]');
		await expect(cbs).toHaveCount(3);
		const put3 = page.waitForResponse((r) => r.url().includes('/answers') && r.request().method() === 'PUT');
		await cbs.nth(0).check(); await cbs.nth(2).check();
		expect((await (await put3).json())?.success, 'multi save').toBe(true);
		const stored = db(`SELECT value FROM oc_kzc_form_ans WHERE form_id=${multiFormId} AND field_key='themen'`);
		expect(stored).toBe('Alpha,Gamma');
		await page.locator('button[data-kzc-action="submit"]').click();
		await page.locator('#kzc-start .kzc-table-wrap').first().waitFor({ state: 'visible', timeout: 15000 });

		// C — the submitted form lands in the Done group as a read-only View —
		// the client-side counterpart of the staff eye action.
		const doneCard = page.locator('#kzc-start tr', { hasText: tpl2Name }).first();
		await expect(doneCard.locator('.kzc-badge', { hasText: /Submitted|Eingereicht/ })).toBeVisible();
		await doneCard.locator('button[data-kzc-action="open"]').click();
		await expect(page.locator('.kzc-checkgroup input[type="checkbox"]').first()).toBeDisabled();
		expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
	});

	test('staff: client summary lists the org\'s sent forms plus every section', async ({ page, request }) => {
		test.skip(!authed, 'no creds');
		// A pending approval must point at a real file that resolves in the
		// staff caller's mount view — checkVoid() voids rows whose file_id is
		// unreachable (rootFolder->getById only sees the caller's mounts), and
		// its etag must still match at render time. Uploading the target via
		// WebDAV as the run user guarantees both; picking an arbitrary row from
		// oc_filecache can bind another user's home storage and void the row.
		const { username, password } = creds();
		const davAuth = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
		const fileBody = `kzc-e2e-overdue-${TAG}`;
		apprDavUrl = `${BASE}/remote.php/dav/files/${username}/e2e-appr-${TAG}.txt`;
		const put = await request.put(apprDavUrl, { headers: { Authorization: davAuth }, data: fileBody });
		expect(put.ok(), 'webdav upload for approval target').toBeTruthy();
		const [seedFileId, seedFileEtag] = db(`SELECT f.fileid,f.etag FROM oc_filecache f JOIN oc_storages s ON s.numeric_id=f.storage WHERE s.id='home::${username}' AND f.path='files/e2e-appr-${TAG}.txt' LIMIT 1`).split('\t');
		const seedSha = createHash('sha256').update(fileBody).digest('hex');
		expect(parseInt(seedFileId, 10) > 0, 'uploaded approval target in filecache').toBeTruthy();
		// one open + one submitted form + one open document request for this
		// org, seeded directly (earlier legs may have left their own rows —
		// count against the DB, not a guess)
		db(`INSERT INTO oc_kzc_form (org_id,tpl_id,state,submitted_by,submitted_at,created_at) VALUES
			(${orgId},${tplId},'open',NULL,NULL,NOW()),
			(${orgId},${tplId},'submitted','portal:${TAG}',NOW(),NOW());
			INSERT INTO oc_kzc_req (org_id,title,state,created_by,created_at) VALUES (${orgId},'Req ${TAG}','open','system:test',NOW());
			INSERT INTO oc_kzc_req_item (req_id,position,label,kind,state) SELECT id,0,'Item ${TAG}','upload','open' FROM oc_kzc_req WHERE org_id=${orgId} AND title='Req ${TAG}';
			INSERT INTO oc_kzc_approval (org_id,file_id,file_sha256,file_etag,file_name,state,requested_by,requested_at,deadline) VALUES
				(${orgId},0,REPEAT('a',64),'e2e1','Appr ${TAG} rejected.pdf','rejected','system:test',NOW(),NULL);
			INSERT INTO oc_kzc_approval (org_id,file_id,file_sha256,file_etag,file_name,state,requested_by,requested_at,deadline) VALUES
				(${orgId},${seedFileId},'${seedSha}','${seedFileEtag}','Appr ${TAG} overdue.pdf','pending','system:test',NOW(),'2020-01-01');
			INSERT INTO oc_kzc_task (org_id,title,note,status,priority,portal_visibility,revision,created_by,assignee,created_at,updated_at,due_date)
				VALUES (${orgId},'Task ${TAG}',NULL,'new','normal','status',1,'system:test',NULL,NOW(),NOW(),'2026-12-31');`);
		const expected = parseInt(db(`SELECT COUNT(*) FROM oc_kzc_form WHERE org_id=${orgId}`), 10);

		const errors = [];
		page.on('pageerror', (e) => errors.push(String(e)));
		await login(page, creds());
		await page.goto(`${APP}/?view=orgs`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-row', { hasText: ORG_NAME }).first().click();

		// Questionnaires card: the org's forms render with template name,
		// state badge, and the same action verbs as the sent list. The card
		// caps at 10 rows — anything beyond collapses into a footer link.
		const fl = page.locator('#kzc-orgforms');
		await expect(fl.locator('.kzc-dev').first()).toBeVisible({ timeout: 15000 });
		const shown = Math.min(10, expected);
		// rows are newest-first; an overflow footer row adds one more .kzc-dev
		expect(await fl.locator('.kzc-dev').count()).toBe(shown + (expected > 10 ? 1 : 0));
		expect(await fl.locator('.kzc-dev', { hasText: TPL_NAME }).count()).toBe(shown);
		await expect(fl.locator('.kzc-badge', { hasText: /Open|Offen/ }).first()).toBeVisible();
		await expect(fl.locator('.kzc-badge', { hasText: /Submitted|Eingereicht/ }).first()).toBeVisible();
		await expect(fl.locator('button[data-kzc-action="view-form"]').first()).toBeVisible();
		await expect(fl.locator('button[data-kzc-action="remind"]').first()).toBeVisible();
		if (expected > 10) {
			const more = expected - 10;
			await expect(fl).toContainText(new RegExp(`(and|und) ${more} (more|weitere)`));
			await expect(fl.locator('button[data-kzc-action="view-all"]')).toBeVisible();
		}

		// The rest of the client picture renders too: chat entry point, the
		// seeded request row, and honest empty states where no rows exist.
		await expect(page.locator('#kzc-open-chat')).toBeVisible();
		const body = page.locator('#kzc-body');
		const reqRow = page.locator('#kzc-orgreqs .kzc-dev', { hasText: `Req ${TAG}` });
		await expect(reqRow).toBeVisible();
		await expect(reqRow.locator('.kzc-badge')).toContainText(/open|offen/i);
		await expect(body).toContainText(/This folder is empty\.|Dieser Ordner ist leer\./);

		// Approvals render states as localized badges — never raw server
		// strings — and a pending row past its deadline carries Overdue.
		const appr = page.locator('#kzc-appr');
		const rejectedRow = appr.locator('.kzc-dev', { hasText: `Appr ${TAG} rejected.pdf` });
		await expect(rejectedRow.locator('.kzc-badge--danger')).toContainText(/rejected|abgelehnt/i);
		await expect(rejectedRow.locator('button[data-kzc-action="withdraw"]')).toHaveCount(0);
		const overdueRow = appr.locator('.kzc-dev', { hasText: `Appr ${TAG} overdue.pdf` });
		await expect(overdueRow.locator('.kzc-badge', { hasText: /Overdue|Überfällig/ })).toBeVisible();
		await expect(overdueRow.locator('button[data-kzc-action="withdraw"]')).toBeVisible();

		// Task detail opened from the summary returns to the summary on save —
		// not to the board — and the re-render keeps the reader's scroll offset.
		const taskRow = page.locator('#kzc-orgtasks .kzc-dev', { hasText: `Task ${TAG}` });
		await expect(taskRow).toBeVisible();
		// scroll into view first: the refresh must restore this exact offset —
		// capture after scrolling, not before the click auto-scrolls
		await taskRow.scrollIntoViewIfNeeded();
		const sc = () => page.evaluate(() => document.getElementById('app-content').scrollTop);
		const scrollBefore = await sc();
		await taskRow.locator('button[data-kzc-action="task-details"]').click();
		const dlg = page.locator('dialog[open]');
		await expect(dlg).toBeVisible();
		// quiet refresh keeps the OLD #kzc-body painted until commitBody swaps —
		// row-visibility alone can't prove the save's repaint landed, so pin the
		// pre-save node and wait for the swap before measuring anything else.
		const preSaveBody = await page.locator('#kzc-body').elementHandle();
		await dlg.locator('button[value="ok"]').click();
		await expect(dlg).toBeHidden({ timeout: 10000 });
		await page.waitForFunction((old) => document.getElementById('kzc-body') !== old, preSaveBody, { timeout: 15000 });
		await expect(page.locator('#kzc-orgtasks .kzc-dev', { hasText: `Task ${TAG}` })).toBeVisible({ timeout: 15000 });
		await expect(page.locator('.kzc-orginfo')).toBeVisible(); // still the org detail, not the board
		expect(Math.abs(await sc() - scrollBefore), 'scroll offset drifted on task save').toBeLessThanOrEqual(2);

		// Cancel must not save or re-render: Abbrechen closes the dialog
		// without firing the task PUT, without a 'Saved.' toast, and leaves
		// the painted #kzc-body node untouched (no skeleton collapse/flicker).
		const taskPuts = [];
		page.on('request', (rq) => { if (rq.method() === 'PUT' && /\/api\/portal\/tasks\//.test(rq.url())) taskPuts.push(rq.url()); });
		await taskRow.locator('button[data-kzc-action="task-details"]').click();
		await expect(dlg).toBeVisible();
		await page.evaluate(() => { window.__cancelProbe = document.getElementById('kzc-body'); });
		await dlg.locator('.kzc-dialog__cancel').click();
		await expect(dlg).toBeHidden({ timeout: 10000 });
		await page.waitForTimeout(800);
		expect(taskPuts, 'cancel fired a task PUT').toEqual([]);
		await expect(page.locator('#kzc-toasts .kzc-toast', { hasText: /Saved|Gespeichert/ })).toHaveCount(0);
		expect(await page.evaluate(() => document.getElementById('kzc-body') === window.__cancelProbe),
			'cancel re-rendered the page').toBe(true);

		// Section order: Requests first, Tasks second — then questionnaires,
		// approvals+documents adjacent, admin plumbing trails.
		const titles = await page.locator('#kzc-body .kzc-card__title').allTextContents();
		const idx = (s) => titles.findIndex((t) => t === s);
		expect(idx('Requests')).toBeGreaterThanOrEqual(0);
		expect(idx('Tasks')).toBe(idx('Requests') + 1);
		expect(idx('Questionnaires')).toBe(idx('Tasks') + 1);
		expect(idx('Questionnaires')).toBeLessThan(idx('Contacts'));

		// Contacts: the e-mail stays inspectable after creation, and Edit
		// corrects it in place (PUT member route) — no remove+re-add dance.
		const memberRow = page.locator('#kzc-members .kzc-dev', { hasText: `Forms E2E ${TAG}` });
		await expect(memberRow).toBeVisible();
		await expect(memberRow).toContainText(CLIENT_EMAIL);
		await memberRow.locator('button[data-kzc-action="edit-contact"]').click();
		const cdlg = page.locator('dialog[open]');
		await expect(cdlg).toBeVisible();
		const nameInput = cdlg.locator('input[name="displayName"]');
		await expect(nameInput).toHaveValue(`Forms E2E ${TAG}`);
		await nameInput.fill(`Forms Renamed ${TAG}`);
		await cdlg.locator('button[value="ok"]').click();
		await expect(page.locator('#kzc-members .kzc-dev', { hasText: `Forms Renamed ${TAG}` })).toBeVisible({ timeout: 15000 });
		await expect(page.locator('#kzc-members .kzc-dev', { hasText: `Forms Renamed ${TAG}` })).toContainText(CLIENT_EMAIL);

		// Status is a colour-coded pill — active=success, disabled=neutral —
		// and flips through the real Disable/Enable round-trip.
		const renamedRow = page.locator('#kzc-members .kzc-dev', { hasText: `Forms Renamed ${TAG}` });
		await expect(renamedRow.locator('.kzc-badge--success')).toContainText(/active|aktiv/);
		await renamedRow.locator('button[data-kzc-action="identity-toggle"]').click();
		await expect(renamedRow.locator('.kzc-badge--neutral')).toContainText(/disabled|deaktiviert/, { timeout: 15000 });
		await renamedRow.locator('button[data-kzc-action="identity-toggle"]').click();
		await expect(renamedRow.locator('.kzc-badge--success')).toContainText(/active|aktiv/, { timeout: 15000 });

		// Upload links: create button lives in the card header actions like
		// every other card; numeric fields carry min/max + hints; the created
		// dialog shows a readonly URL field + Copy (no phantom empty input).
		const ucard = page.locator('.kzc-card:has(#kzc-ulinks)');
		await ucard.locator('.kzc-card__header-actions .kzc-btn').click();
		const udlg = page.locator('dialog[open]');
		await expect(udlg).toBeVisible();
		await expect(udlg.locator('input[name="expiryDays"]')).toHaveAttribute('min', '1');
		await expect(udlg.locator('input[name="expiryDays"]')).toHaveAttribute('max', '30');
		await expect(udlg.locator('input[name="maxFiles"]')).toHaveAttribute('min', '1');
		await expect(udlg.locator('input[name="maxFiles"]')).toHaveAttribute('max', '50');
		await expect(udlg.locator('input[name="maxMb"]')).toHaveAttribute('min', '1');
		await expect(udlg.locator('input[name="maxMb"]')).toHaveAttribute('max', '1024');
		await expect(udlg.locator('input[name="showOrg"]')).toBeChecked({ checked: false });
		await expect(udlg.locator('.kzc-field__hint')).toHaveCount(3);
		await udlg.locator('input[name="label"]').fill(`E2E link ${TAG}`);
		await udlg.locator('input[name="showOrg"]').check();
		await udlg.locator('button[value="ok"]').click();
		const ldlg = page.locator('dialog[open]:has(#kzc-ulink-url)');
		await expect(ldlg.locator('#kzc-ulink-url')).toBeVisible({ timeout: 15000 });
		await expect(ldlg.locator('#kzc-ulink-url')).toHaveAttribute('readonly', '');
		const linkUrl = await ldlg.locator('#kzc-ulink-url').inputValue();
		expect(linkUrl).toContain('/portal/u/');
		await expect(ldlg.locator('button[data-kzc-action="copy"]')).toBeVisible();
		await expect(ldlg.locator('.kzc-input:not(#kzc-ulink-url)')).toHaveCount(0); // no phantom field
		await ldlg.locator('button[value="ok"]').click();
		const urow = page.locator('#kzc-ulinks .kzc-dev', { hasText: `E2E link ${TAG}` });
		await expect(urow).toBeVisible({ timeout: 15000 });
		await expect(urow.locator('.kzc-badge--success')).toContainText(/active|aktiv/);
		await expect(urow).toContainText(/until|bis|indtil|à|fino/);

		// guest upload page: dropzone renders, file uploads through the real
		// endpoint, showOrg puts the client name on the page
		await page.goto(linkUrl);
		await expect(page.locator('#kzc-ulink-drop')).toBeVisible({ timeout: 15000 });
		await expect(page.locator('#kzc-portal')).toContainText(ORG_NAME);
		await page.setInputFiles('#kzc-ulink-file', { name: `ulink-${TAG}.txt`, mimeType: 'text/plain', buffer: Buffer.from('e2e') });
		await expect(page.locator('.kzc-uplist__row', { hasText: `ulink-${TAG}.txt` })).toBeVisible();
		await page.locator('#kzc-ulink-btn').click();
		await expect(page.locator('#kzc-ulink-status')).toContainText(/Uploaded|Hochgeladen|Uploadé/, { timeout: 15000 });

		// back on the staff page: the row shows 1/20 files; create-similar
		// reopens the dialog prefilled with the link's limits
		await page.goto(`${APP}/?view=orgs`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-row', { hasText: ORG_NAME }).first().click();
		const urow2 = page.locator('#kzc-ulinks .kzc-dev', { hasText: `E2E link ${TAG}` });
		await expect(urow2).toContainText('1/20', { timeout: 15000 });
		await urow2.locator('.kzc-icon-btn').first().click();
		const sdlg = page.locator('dialog[open]');
		await expect(sdlg.locator('input[name="label"]')).toHaveValue(`E2E link ${TAG}`);
		await expect(sdlg.locator('input[name="maxFiles"]')).toHaveValue('20');
		await expect(sdlg.locator('input[name="showOrg"]')).toBeChecked();
		await sdlg.press('Escape');

		// E-mail intake: Enable without instance config must NOT look dead —
		// the card shows "waiting for setup" + a pointer to Settings → E-mail.
		const putInbound = (local, domain) => page.evaluate(async (cfg) => {
			const r = await fetch(OC.generateUrl('/apps/kanzleicheck/api/portal/settings'), { method: 'PUT', headers: { 'requesttoken': OC.requestToken, 'OCS-APIREQUEST': 'true', 'Content-Type': 'application/json' }, body: JSON.stringify({ inbound: cfg }) });
			if (!r.ok) throw new Error('settings save failed: ' + r.status);
		}, { local, domain });
		await putInbound('', ''); // deterministic: instance starts unconfigured
		await page.goto(`${APP}/?view=orgs`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-row', { hasText: ORG_NAME }).first().click();
		const icard = page.locator('.kzc-card:has(button[data-kzc-action="intake-toggle"])');
		await expect(icard.locator('.kzc-badge--neutral')).toContainText(/disabled|deaktiviert/i, { timeout: 15000 });
		await icard.locator('button[data-kzc-action="intake-toggle"]').click();
		await expect(icard.locator('.kzc-kvrow .kzc-badge--warn')).toContainText(/Waiting for setup|Wartet auf/i, { timeout: 15000 });
		const setupHint = icard.locator('p.kzc-muted', { hasText: /Settings|Einstellungen/ });
		await expect(setupHint).toBeVisible();
		await expect(setupHint).not.toHaveClass(/kzc-badge/);
		await expect(icard.locator('button[data-kzc-action="intake-rotate"]')).toHaveCount(0); // rotate needs an address
		await icard.locator('button[data-kzc-action="intake-toggle"]').click();
		const ddlg = page.locator('dialog[open]');
		await expect(ddlg).toContainText(/dropped silently|verworfen/i);
		await ddlg.locator('button[value="ok"]').click();
		await expect(icard.locator('.kzc-badge--neutral')).toContainText(/disabled|deaktiviert/i, { timeout: 15000 });

		// With intake addressing configured the same Enable produces a real
		// copyable address; rotate regenerates it; disable returns to neutral.
		await putInbound('intake', 'e2e.invalid');
		await icard.locator('button[data-kzc-action="intake-toggle"]').click();
		const addrEl = icard.locator('code.kzc-mono');
		await expect(addrEl).toBeVisible({ timeout: 15000 });
		await expect(addrEl).toContainText(/^intake\+in-\d+-.+@e2e\.invalid$/);
		await expect(icard.locator('button[data-kzc-action="copy"]')).toBeVisible();
		await expect(icard.locator('.kzc-badge--success')).toContainText(/active|aktiv/i);
		const addr1 = await addrEl.textContent();
		await icard.locator('button[data-kzc-action="intake-rotate"]').click();
		await page.locator('dialog[open]').locator('button[value="ok"]').click();
		await expect(addrEl).not.toHaveText(addr1, { timeout: 15000 });
		await icard.locator('button[data-kzc-action="intake-toggle"]').click();
		await page.locator('dialog[open]').locator('button[value="ok"]').click();
		await expect(icard.locator('.kzc-badge--neutral')).toContainText(/disabled|deaktiviert/i, { timeout: 15000 });
		await expect(addrEl).toHaveCount(0);
		await putInbound('', ''); // leave the instance unconfigured for other runs

		// Deep link: a request row's chevron lands on the client-filtered
		// requests view — scrolled to and highlighting *that* request's band
		// (?request=N), not just the shared client list.
		await reqRow.locator('button[data-kzc-action="view-request"]').click();
		// UX-11: requests lives under the intake chrome — canonical deep link
		await expect(page).toHaveURL(/view=intake&tab=requests&client=[0-9]+&request=[0-9]+/);
		const targetGroup = page.locator('.kzc-req-group--target', { hasText: `Req ${TAG}` });
		await expect(targetGroup).toBeVisible({ timeout: 15000 });
		await expect(page.locator('#kzc-body', { hasText: `Req ${TAG}` })).toBeVisible({ timeout: 15000 });
		expect(errors, `page errors: ${errors.join(' | ')}`).toEqual([]);
	});

	test('staff: document rows link into Files only when the user can reach them', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		// accessible=true → the row is a fileid deep link into Files (new tab);
		// accessible=false/missing → plain text, never a link that would 404
		await page.route(`**/api/portal/orgs/${orgId}/documents`, (route) => route.fulfill({
			status: 200, contentType: 'application/json',
			body: JSON.stringify({ success: true, data: { files: [
				{ id: 424242, name: `Open ${TAG}.pdf`, size: 2048, accessible: true },
				{ id: 424243, name: `Locked ${TAG}.pdf`, size: 100, accessible: false },
			] } }),
		}));
		await page.route(`**/api/portal/orgs/${orgId}/approvals`, (route) => route.fulfill({
			status: 200, contentType: 'application/json',
			body: JSON.stringify({ success: true, data: { approvals: [
				{ id: 910001, fileId: 424242, fileName: `Open ${TAG}.pdf`, state: 'pending', deadline: null, requestedAt: '2026-01-01T00:00:00Z', decidedBy: null, decidedAt: null, sha: 'aa', accessible: true },
				{ id: 910002, fileId: 424243, fileName: `Locked ${TAG}.pdf`, state: 'approved', deadline: null, requestedAt: '2026-01-01T00:00:00Z', decidedBy: 'Client', decidedAt: '2026-01-02T00:00:00Z', sha: 'bb', accessible: false },
			] } }),
		}));
		await page.goto(`${APP}/?view=orgs`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-row', { hasText: ORG_NAME }).first().click();
		const dl = page.locator('#kzc-orgdocs');
		const link = dl.locator('.kzc-dev', { hasText: `Open ${TAG}.pdf` }).locator('a');
		await expect(link).toBeVisible({ timeout: 15000 });
		await expect(link).toHaveAttribute('href', /apps\/files\/\?fileid=424242/);
		await expect(link).toHaveAttribute('target', '_blank');
		await expect(link).toHaveAttribute('rel', /noopener/);
		const locked = dl.locator('.kzc-dev', { hasText: `Locked ${TAG}.pdf` });
		await expect(locked).toBeVisible();
		await expect(locked.locator('a')).toHaveCount(0);
		await expect(dl).toContainText('2.0 KB'); // size column still renders for locked rows

		// cross-link: a doc row with a live approval carries its state badge,
		// and the approval row's filename links into Files under the same gate
		const openRow = dl.locator('.kzc-dev', { hasText: `Open ${TAG}.pdf` });
		await expect(openRow.locator('.kzc-badge')).toContainText(/pending|offen|ausstehend/i);
		await expect(openRow.locator('button[data-kzc-action="request-approval"]')).toBeVisible();
		await expect(locked.locator('button[data-kzc-action="request-approval"]')).toHaveCount(0);
		const apprRow = page.locator('#kzc-appr .kzc-dev', { hasText: `Open ${TAG}.pdf` });
		await expect(apprRow.locator('a[href*="fileid="]')).toHaveAttribute('href', /apps\/files\/\?fileid=424242/);
		const apprLocked = page.locator('#kzc-appr .kzc-dev', { hasText: `Locked ${TAG}.pdf` });
		await expect(apprLocked.locator('a[href*="fileid="]')).toHaveCount(0);

		// adjacency: Requests→Tasks second slot; Approvals directly above
		// Documents (workflow over inventory)
		const cardIds = await page.locator('#kzc-body .kzc-list[id]').evaluateAll((els) => els.map((e) => e.id));
		expect(cardIds.indexOf('kzc-orgtasks')).toBe(cardIds.indexOf('kzc-orgreqs') + 1);
		expect(cardIds.indexOf('kzc-appr')).toBeGreaterThanOrEqual(0);
		expect(cardIds.indexOf('kzc-orgdocs')).toBe(cardIds.indexOf('kzc-appr') + 1);

		await page.unroute(`**/api/portal/orgs/${orgId}/documents`);
		await page.unroute(`**/api/portal/orgs/${orgId}/approvals`);
	});

	test('staff: a failed list fetch shows an error note, never a fake "none yet"', async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		// 500 the forms list — the card must not claim "None sent yet."
		await page.route(`**/api/portal/forms?orgId=*`, (route) =>
			route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, error: 'E2E' }) }));
		await page.goto(`${APP}/?view=orgs`, { waitUntil: 'domcontentloaded' });
		await page.locator('.kzc-row', { hasText: ORG_NAME }).first().click();
		const fl = page.locator('#kzc-orgforms');
		await expect(fl).toContainText(/Could not load this list\.|konnte nicht geladen werden/, { timeout: 15000 });
		await expect(fl).not.toContainText(/None sent yet\.|Noch keine gesendet\./);
		await page.unroute('**/api/portal/forms?orgId=*');
	});
});
