// @ts-check
/**
 * Staff board filter panel (§3.6b recipe A): the panel renders labeled
 * selects for Client / Due / Priority / Assignee / Task type, applies
 * filters live (server round-trip narrows the columns), shows removable
 * active-filter chips, survives a zero-result filter with a clear-filters
 * recovery action, and keeps focus inside the panel across quiet rebuilds.
 */
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const authed = hasCreds();
const TAG = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const REF = 'BFLT-E2E-' + TAG;
const ORG_NAME = 'Filter Board Mandat ' + TAG;
let orgId = 0;
let otherOrgId = 0;
let taskId = 0;

function db(sql) {
	const r = spawnSync('docker', ['exec', '-i', 'nextcloud-mariadb', 'sh', '-c',
		'mariadb -unextcloud -p"$MYSQL_PASSWORD" nextcloud -N -e "$1"', 'sh', sql],
	{ encoding: 'utf8', timeout: 60_000 });
	if (r.status !== 0) throw new Error(`db() failed status=${r.status} stderr=${(r.stderr || '').trim()} sql=${sql.slice(0, 120)}`);
	return (r.stdout || '').trim();
}

async function openBoard(page) {
	await page.goto(`${APP}/?view=board`, { waitUntil: 'domcontentloaded' });
	await page.locator('.kzc-filter-panel').waitFor({ state: 'visible', timeout: 15000 });
}

/* Single-select combobox (§3.6.7): focus opens the roster listbox, typing
   narrows it, click commits the option into input + hidden carrier. */
async function pickOrg(page, inputId, name) {
	const inp = page.locator(`#${inputId}`);
	await inp.click();
	await inp.fill(name);
	const list = page.locator(`#${inputId}-results`);
	await list.waitFor({ state: 'visible' });
	await list.locator('li[role="option"]', { hasText: name }).first().click();
	await expect(inp).toHaveValue(name);
}

test.describe('staff board filter panel', () => {
	test.beforeAll(() => {
		db(`DELETE FROM oc_kzc_task WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref IN ('${REF}','${REF}-B'));
DELETE FROM oc_kzc_org WHERE ref IN ('${REF}','${REF}-B');
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('${ORG_NAME}','${REF}','company','active',0,'system:test',NOW(),NOW()),('${ORG_NAME} B','${REF}-B','company','active',0,'system:test',NOW(),NOW());`);
		orgId = parseInt(db(`SELECT id FROM oc_kzc_org WHERE ref='${REF}'`), 10);
		otherOrgId = parseInt(db(`SELECT id FROM oc_kzc_org WHERE ref='${REF}-B'`), 10);
		const uid = (process.env.NC_ADMIN_USER || '').replace(/'/g, "''");
		db(`INSERT INTO oc_kzc_task (org_id,title,status,priority,portal_visibility,revision,created_by,assignee,created_at,updated_at) SELECT id,'FilterProbe','new','urgent','status',1,'system:test','${uid}',NOW(),NOW() FROM oc_kzc_org WHERE ref='${REF}';`);
		taskId = parseInt(db(`SELECT id FROM oc_kzc_task WHERE org_id=${orgId}`), 10);
		test.skip(!(orgId > 0 && taskId > 0), 'seed failed');
	});

	test.afterAll(() => {
		if (taskId > 0) db(`DELETE FROM oc_kzc_audit WHERE target_type='task' AND target_id=${taskId};`);
		if (orgId > 0) db(`DELETE FROM oc_kzc_task WHERE org_id IN (${orgId},${otherOrgId}); DELETE FROM oc_kzc_org WHERE id IN (${orgId},${otherOrgId});`);
	});

	test.beforeEach(async ({ page }) => {
		test.skip(!authed, 'no creds');
		await login(page, creds());
		await openBoard(page);
	});

	test('filter panel has no banner or Apply, and Clear is an icon button', async ({ page }) => {
		const panel = page.locator('.kzc-filter-panel');
		const translate = (msgid) => page.evaluate((s) => (window.OC && window.OC.L10N && window.OC.L10N.translate) ? window.OC.L10N.translate('kanzleicheck', s) : s, msgid);
		await expect(panel.locator('.kzc-filter-panel__head')).toHaveCount(0);
		await expect(panel.locator('#kzc-board-filter-title')).toHaveCount(0);
		await expect(panel.locator('form')).toHaveAttribute('aria-label', await translate('Filter tasks'));
		await expect(page.locator('#kzc-bf-orgId')).toBeVisible();
		await expect(page.locator('#kzc-bf-due')).toBeVisible();
		await expect(page.locator('#kzc-bf-priority')).toBeVisible();
		await expect(page.locator('#kzc-bf-assignee')).toBeVisible();
		await expect(page.locator('#kzc-bf-series')).toBeVisible();
		await expect(panel.locator('button[type="submit"]')).toHaveCount(0);
		const clear = panel.locator('[data-filter-clear]');
		await expect(clear).toBeVisible();
		await expect(clear).toHaveAttribute('aria-label', await translate('Clear'));
		const box = await clear.boundingBox();
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
		for (const id of ['kzc-bf-orgId', 'kzc-bf-due', 'kzc-bf-priority', 'kzc-bf-assignee', 'kzc-bf-series']) {
			await expect(panel.locator(`label[for="${id}"]`)).toHaveCount(1);
		}
	});

	test('Clear stays a 44px target when the fields stack', async ({ page }) => {
		await page.setViewportSize({ width: 375, height: 800 });
		await openBoard(page);
		const clear = page.locator('.kzc-filter-panel [data-filter-clear]');
		const box = await clear.boundingBox();
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
		await expect(page.locator('.kzc-filter-panel__head')).toHaveCount(0);
		await expect(page.locator('#kzc-bf-priority')).toBeVisible();
	});

	test('priority select narrows the board and shows a removable chip', async ({ page }) => {
		const card = page.locator(`[data-task-id="${taskId}"]`);
		await card.waitFor({ state: 'visible' });
		const [req] = await Promise.all([
			page.waitForRequest(r => r.url().includes('/api/portal/board') && r.url().includes('priority')),
			page.locator('#kzc-bf-priority').selectOption('urgent'),
		]);
		expect(decodeURIComponent(req.url())).toContain('filter[priority]=urgent');
		// urgent seed stays; chip row appears
		await expect(card).toBeVisible();
		const chip = page.locator('.kzc-filter-summary .kzc-chip--filter').first();
		await expect(chip).toBeVisible();
		// a priority the seed does not match removes our card (other tenants'
		// cards may remain — only the seed's presence is asserted)
		await page.locator('#kzc-bf-priority').selectOption('low');
		await expect(card).toHaveCount(0);
		// chip removal restores the board
		await page.locator('.kzc-filter-summary .kzc-chip--filter').first().click();
		await card.waitFor({ state: 'visible' });
	});

	test('assignee=mine resolves server-side (was a literal-string dead end)', async ({ page }) => {
		const card = page.locator(`[data-task-id="${taskId}"]`);
		await card.waitFor({ state: 'visible' });
		await Promise.all([
			page.waitForResponse(r => decodeURIComponent(r.url()).includes('filter[assignee]=mine') && r.status() === 200),
			page.locator('#kzc-bf-assignee').selectOption('mine'),
		]);
		await expect(card).toBeVisible(); // seeded task has assignee=<admin uid>
	});

	test('client combobox narrows to the seeded org and clears back', async ({ page }) => {
		const card = page.locator(`[data-task-id="${taskId}"]`);
		await card.waitFor({ state: 'visible' });
		await pickOrg(page, 'kzc-bf-orgId', ORG_NAME);
		await expect(card).toBeVisible();
		// a different org hides the card → empty state offers a Clear action
		await pickOrg(page, 'kzc-bf-orgId', ORG_NAME + ' B');
		await expect(card).toHaveCount(0);
		const clearBtn = page.locator('.kzc-empty-state').locator('button', { hasText: 'Clear' }).first();
		await expect(clearBtn).toBeVisible();
		await clearBtn.click();
		await card.waitFor({ state: 'visible' });
	});

	test('client combobox: browse-on-focus, typeahead, chip shows the name', async ({ page }) => {
		const inp = page.locator('#kzc-bf-orgId');
		await inp.waitFor({ state: 'visible' });
		// WAI-ARIA wiring + browse: focus alone opens the roster (first 8 shown)
		await expect(inp).toHaveAttribute('role', 'combobox');
		await inp.focus();
		const list = page.locator('#kzc-bf-orgId-results');
		await list.waitFor({ state: 'visible' });
		await expect(list.locator('li[role="option"][data-id]').first()).toBeVisible();
		// typeahead narrows to the two seeded orgs, then to one
		await inp.fill(ORG_NAME);
		await expect(list.locator('li[role="option"][data-id]')).toHaveCount(2); // seed + B
		await inp.fill(ORG_NAME + ' B');
		await expect(list.locator('li[role="option"]')).toHaveCount(1);
		// Enter on the input commits the first listed option
		const [req] = await Promise.all([
			page.waitForRequest(r => r.url().includes('/api/portal/board') && decodeURIComponent(r.url()).includes('filter[orgId]=')),
			page.keyboard.press('Enter'),
		]);
		expect(decodeURIComponent(req.url())).toContain(`filter[orgId]=${otherOrgId}`);
		// the quiet rebuild swaps the whole panel — wait for it to settle or
		// the chip click can land on a detached node (click lost, no event).
		// aria-expanded=true marks the REBUILT picker: focus restore →
		// browse-on-focus opens its listbox; pre-rebuild it stays closed.
		await expect(inp).toHaveAttribute('aria-expanded', 'true', { timeout: 20000 });
		await expect(inp).toHaveValue(ORG_NAME + ' B');
		// hidden carrier + chip carry id and NAME respectively
		await expect(page.locator('#kzc-bf-orgId-v')).toHaveValue(String(otherOrgId));
		await expect(page.locator('.kzc-filter-summary .kzc-chip--filter').first()).toContainText(ORG_NAME + ' B');
		// chip removal clears both carrier and visible label
		await page.locator('.kzc-filter-summary .kzc-chip--filter').first().click();
		await expect(page.locator('#kzc-bf-orgId')).toHaveValue('');
	});

	test('sort select drives the server ?sort=&dir= contract and survives rebuilds', async ({ page }) => {
		const sort = page.locator('#kzc-bf-sort');
		await sort.waitFor({ state: 'visible' });
		// a sort choice refires the board fetch carrying the contract pair
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/portal/board') && r.url().includes('sort=title') && r.url().includes('dir=asc'), { timeout: 15000 }),
			sort.selectOption('title:asc'),
		]);
		// BOARD_SORT persists across the quiet rebuild — the rebuilt select
		// still shows the choice (fresh node, same id).
		await expect(page.locator('#kzc-bf-sort')).toHaveValue('title:asc');
		// clearing to the default order refires WITHOUT the sort params
		await Promise.all([
			page.waitForResponse((r) => r.url().includes('/api/portal/board') && !r.url().includes('sort='), { timeout: 15000 }),
			page.locator('#kzc-bf-sort').selectOption(''),
		]);
	});

	test('focus returns to the changed select after the quiet rebuild', async ({ page }) => {
		const due = page.locator('#kzc-bf-due');
		await due.waitFor({ state: 'visible' });
		await due.focus();
		await due.selectOption('overdue');
		await expect(page.locator('#kzc-bf-due')).toBeFocused();
	});

	test('clearing filters does not open the client list', async ({ page }) => {
		const combo = page.locator('#kzc-bf-orgId');
		const list = page.locator('#kzc-bf-orgId-results');
		const stayedShut = async () => {
			await expect(combo).toHaveAttribute('aria-expanded', 'false');
			await page.waitForTimeout(500);
			await expect(combo).toHaveAttribute('aria-expanded', 'false');
			await expect(list).toBeHidden();
		};
		// Alle zurücksetzen — the chip-row clear, after a client was chosen
		// and the rebuilt field has opened its list.
		await pickOrg(page, 'kzc-bf-orgId', ORG_NAME);
		await expect(combo).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Escape');
		await page.getByRole('button', { name: 'Clear all' }).click();
		await expect(page.locator('#kzc-bf-orgId-v')).toHaveValue('');
		await stayedShut();
		// The icon clear, after a select filter (no client involved).
		await page.locator('#kzc-bf-priority').selectOption('urgent');
		await page.locator('.kzc-filter-panel [data-filter-clear]').click();
		await expect(page.locator('#kzc-bf-priority')).toHaveValue('');
		await stayedShut();
		// Removing the client chip, after the choice has reopened the list.
		await pickOrg(page, 'kzc-bf-orgId', ORG_NAME);
		await expect(combo).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Escape');
		await page.locator('.kzc-filter-summary .kzc-chip--filter').first().click();
		await expect(combo).toHaveValue('');
		await stayedShut();
		// Removing a different chip while a client filter is still on.
		await pickOrg(page, 'kzc-bf-orgId', ORG_NAME);
		await expect(combo).toHaveAttribute('aria-expanded', 'true');
		await page.keyboard.press('Escape');
		await page.locator('#kzc-bf-priority').selectOption('urgent');
		const chips = page.locator('.kzc-filter-summary .kzc-chip--filter');
		await expect(chips).toHaveCount(2);
		await chips.nth(1).click();
		await expect(page.locator('#kzc-bf-orgId-v')).not.toHaveValue('');
		await expect(page.locator('#kzc-bf-priority')).toHaveValue('');
		await stayedShut();
		// Empty-state clear.
		await page.locator('#kzc-bf-priority').selectOption('low');
		await page.locator('.kzc-empty-state').locator('button', { hasText: 'Clear' }).click();
		await expect(page.locator(`[data-task-id="${taskId}"]`)).toBeVisible();
		await stayedShut();
	});

	test('filter fields grow with the page', async ({ page }) => {
		const width = () => page.locator('#kzc-bf-orgId').evaluate((el) => el.getBoundingClientRect().width);
		await page.setViewportSize({ width: 1600, height: 900 });
		await openBoard(page);
		const mid = await width();
		const due = await page.locator('#kzc-bf-due').evaluate((el) => el.getBoundingClientRect().width);
		expect(Math.abs(mid - due)).toBeLessThan(8);
		const linedUp = await page.evaluate(() => {
			const field = document.getElementById('kzc-bf-due').getBoundingClientRect();
			const clear = document.querySelector('.kzc-filter-panel [data-filter-clear]').getBoundingClientRect();
			return { top: Math.abs(field.top - clear.top), bottom: Math.abs(field.bottom - clear.bottom) };
		});
		expect(linedUp.top).toBeLessThan(2);
		expect(linedUp.bottom).toBeLessThan(2);
		const span = await page.locator('.kzc-filter-panel--board .kzc-filter-grid').evaluate((el) => {
			const grid = el.getBoundingClientRect();
			const last = el.querySelector('.kzc-filter-field--actions').getBoundingClientRect();
			return grid.right - last.right;
		});
		expect(span).toBeLessThan(8);
		await page.setViewportSize({ width: 2200, height: 900 });
		const wide = await width();
		expect(wide).toBeGreaterThan(mid + 40);
	});

	test('clear button resets every select and the board', async ({ page }) => {
		const card = page.locator(`[data-task-id="${taskId}"]`);
		await card.waitFor({ state: 'visible' });
		await page.locator('#kzc-bf-priority').selectOption('low'); // matches nothing → empty
		await expect(card).toHaveCount(0);
		await page.locator('.kzc-filter-panel [data-filter-clear]').click();
		await card.waitFor({ state: 'visible' });
		await expect(page.locator('#kzc-bf-priority')).toHaveValue('');
	});
});
