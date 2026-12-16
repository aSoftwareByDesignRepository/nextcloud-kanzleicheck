// @ts-check
/**
 * Live-fire proof for the FM/TW non-admin doors (matrix env_gap legs):
 *  - org-staff (non-admin NC user) can create org-scoped rules but can
 *    never persist a global rule (org_id NULL);
 *  - org-staff updating an admin-owned global rule gets uniform 404;
 *  - a portal client token gets uniform 404 for a foreign org's
 *    documents/tasks and 200 for its own org.
 * Fixtures are dev-instance only and cleaned up by marker/created_by.
 */
const { test, expect } = require('@playwright/test');
const { spawnSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const { login, hasCreds, creds, BASE } = require('./helpers/auth.js');
const portalFixture = require('../../e2e/portal-matrix-fixture.js');

const APP = '/index.php/apps/kanzleicheck';
const COMPOSE_ROOT = path.resolve(__dirname, '../../../..');
// Per-run generated password — never a literal credential in a public repo.
// The fixture user is dev-instance only and recreated every run.
const STAFF = { username: 'kzc_atlas_staff', password: crypto.randomBytes(18).toString('base64url') + '!Aa1' };
const MARKER = 'liveproof-twfm';

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	if (r.status !== 0) throw new Error(`db failed: ${(r.stderr || '').slice(0, 200)}`);
	return (r.stdout || '').trim();
}

function occ(args, env = {}) {
	return spawnSync('docker', ['compose', 'exec', '-T', ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
		'nextcloud', 'bash', '-lc', `php /var/www/html/occ ${args}`],
		{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 120_000 });
}

function ensureStaffUser() {
	// Recreate the dev fixture user so the per-run password always matches.
	// NC 35: --password-from-env reads NC_PASS (or OC_PASS).
	occ(`user:delete ${STAFF.username}`);
	const r = occ(`user:add --password-from-env ${STAFF.username}`, { NC_PASS: STAFF.password });
	if (r.status !== 0) {
		throw new Error(`occ user:add failed: ${String(r.stdout || r.stderr || '').slice(0, 300)}`);
	}
}

function cleanupRules() {
	try { db(`DELETE FROM oc_kzc_trule WHERE actions LIKE '%${MARKER}%'`); } catch { /* best effort */ }
}

async function apiPage(browser, c) {
	const ctx = await browser.newContext({ baseURL: BASE });
	const page = await ctx.newPage();
	await login(page, c);
	await page.goto(`${APP}/`, { waitUntil: 'domcontentloaded' });
	const token = await page.evaluate(() => (window.OC && OC.requestToken) || '');
	return { ctx, page, headers: { requesttoken: token } };
}

const rulePayload = (extra = {}) => ({
	trigger: 'status_enter',
	tparams: { status: 'done' },
	actions: [{ action: 'post_chat', params: { body: MARKER } }],
	...extra,
});

test.beforeAll(() => {
	ensureStaffUser();
	cleanupRules();
});

test.afterAll(() => {
	cleanupRules();
});

test('non-admin staff: org rule works, global rule never persists', async ({ browser }) => {
	test.skip(!hasCreds(), 'no creds');
	const orgId = parseInt(db("SELECT id FROM oc_kzc_org WHERE state='active' ORDER BY id LIMIT 1"), 10);
	expect(orgId).toBeGreaterThan(0);

	const staff = await apiPage(browser, STAFF);
	try {
		// board read as non-admin staff (door is open on the dev instance)
		const board = await staff.page.request.get(`${APP}/api/portal/board?orgId=${orgId}`, { headers: staff.headers });
		expect(board.status(), `board status ${board.status()}`).toBe(200);

		// positive control: org-scoped rule
		const created = await staff.page.request.post(`${APP}/api/portal/orgs/${orgId}/rules`, {
			headers: staff.headers, data: rulePayload(),
		});
		expect(created.status(), await created.text()).toBe(201);
		const createdBody = await created.json();
		expect(createdBody.data.rule.orgId).toBe(orgId);
		expect(createdBody.data.rule.global).toBe(false);

		// global attempt by a non-admin: UNIFORM REJECTION (TW-H4) —
		// never a silent org-scoped downgrade, never a global row.
		const globalTry = await staff.page.request.post(`${APP}/api/portal/orgs/${orgId}/rules`, {
			headers: staff.headers, data: rulePayload({ global: true }),
		});
		expect([403, 404], `non-admin global create must be rejected, got ${globalTry.status()}`).toContain(globalTry.status());
		const globalRows = parseInt(db(
			`SELECT COUNT(*) FROM oc_kzc_trule WHERE org_id IS NULL AND created_by='${STAFF.username}'`), 10);
		expect(globalRows).toBe(0);
	} finally {
		await staff.ctx.close();
	}
});

test('non-admin staff updating a global rule gets uniform 404', async ({ browser }) => {
	test.skip(!hasCreds(), 'no creds');
	const orgId = parseInt(db("SELECT id FROM oc_kzc_org WHERE state='active' ORDER BY id LIMIT 1"), 10);
	expect(orgId).toBeGreaterThan(0);

	const admin = await apiPage(browser, creds());
	let globalId = null;
	try {
		const created = await admin.page.request.post(`${APP}/api/portal/orgs/${orgId}/rules`, {
			headers: admin.headers, data: rulePayload({ global: true }),
		});
		expect(created.status(), await created.text()).toBe(201);
		const body = await created.json();
		expect(body.data.rule.global).toBe(true);
		globalId = body.data.rule.id;
	} finally {
		await admin.ctx.close();
	}

	const staff = await apiPage(browser, STAFF);
	try {
		const upd = await staff.page.request.post(`${APP}/api/portal/rules/${globalId}`, {
			headers: staff.headers, data: { enabled: false },
		});
		expect(upd.status()).toBe(404);
	} finally {
		await staff.ctx.close();
	}
});

test('portal client: foreign org is uniform 404, own org is 200', async ({ browser }) => {
	test.skip(!hasCreds(), 'no creds');
	const fx = await portalFixture.setup(browser);
	test.skip(!fx, 'portal fixture unavailable (db unreachable)');
	try {
		const ctx = await browser.newContext({ baseURL: BASE });
		await ctx.addCookies(fx.cookies);
		const page = await ctx.newPage();
		try {
			await page.goto(`${APP}/portal`, { waitUntil: 'domcontentloaded' });
			const own = await page.evaluate(async (app) => {
				const r = await fetch(`${app}/portal/api/orgs`);
				return { status: r.status, body: await r.json().catch(() => null) };
			}, APP);
			expect(own.status).toBe(200);
			const ownIds = (own.body?.data?.orgs || own.body?.data || []).map((o) => o.id).filter(Boolean);
			expect(ownIds.length).toBeGreaterThan(0);

			const foreignId = parseInt(db(
				`SELECT id FROM oc_kzc_org WHERE state='active' AND id NOT IN (${ownIds.join(',')}) ORDER BY id LIMIT 1`), 10);
			expect(foreignId).toBeGreaterThan(0);

			const docs = await page.evaluate(async ({ app, orgId }) => {
				const r = await fetch(`${app}/portal/api/orgs/${orgId}/documents`);
				return r.status;
			}, { app: APP, orgId: foreignId });
			expect(docs).toBe(404);

			const task = await page.evaluate(async ({ app, orgId }) => {
				const r = await fetch(`${app}/portal/api/orgs/${orgId}/tasks/1`);
				return r.status;
			}, { app: APP, orgId: foreignId });
			expect(task).toBe(404);

			const ownDocs = await page.evaluate(async ({ app, orgId }) => {
				const r = await fetch(`${app}/portal/api/orgs/${orgId}/documents`);
				return r.status;
			}, { app: APP, orgId: ownIds[0] });
			expect(ownDocs).toBe(200);
		} finally {
			await ctx.close();
		}
	} finally {
		portalFixture.cleanup(fx.tag, fx.email);
	}
});
