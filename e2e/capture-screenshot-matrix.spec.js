// @ts-check
/**
 * ATLAS screenshot-matrix capture (design-system checklist §VISUAL gate).
 *
 * Drives every surface in e2e/screenshot-matrix.json through the declared
 * viewport × state grid and writes PNGs into
 * .cursor/atlas-farm-v3/artifacts/kanzleicheck/craft/web/. The companion
 * gate check-screenshot-matrix.py verifies completeness.
 *
 * States:
 *   populated — real seeded data visible (atlas fixtures/orgs already in
 *               the dev instance; populated staff views)
 *   current   — state-invariant chrome (login, 404, settings)
 *
 * Staff surfaces need an app-admin login (tests/e2e/.env). Staff views are
 * one SPA — `nav` selects the sidebar .kzc-nav__link after boot.
 *
 * Run: npx playwright test e2e/capture-screenshot-matrix.spec.js
 */
const { test } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { login, hasCreds, creds } = require('../tests/e2e/helpers/auth.js');
const portalFixture = require('./portal-matrix-fixture.js');

const APP = '/index.php/apps/kanzleicheck';
const HERE = __dirname;
const MANIFEST = JSON.parse(fs.readFileSync(path.join(HERE, 'screenshot-matrix.json'), 'utf8'));
const OUT = path.resolve(HERE, '../../../../.cursor/atlas-farm-v3/artifacts/kanzleicheck', MANIFEST.outDir);
const authed = hasCreds();
fs.mkdirSync(OUT, { recursive: true });

async function shot(page, name) {
	await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: false });
}

async function visitStaff(page, surface) {
	await login(page, creds());
	// deep-link boot param (same ?view= mechanism notification mails use) —
	// nav buttons collapse into a menu at mobile widths and can't be clicked.
	// Dedicated template routes (e.g. /settings/about) go straight to path;
	// they render inside the shell chrome, so the wait keys off #kzc-main-content.
	const dedicated = surface.path && surface.path !== '/';
	const target = dedicated ? surface.path : (surface.nav ? `/?view=${surface.nav}${surface.tab ? `&tab=${surface.tab}` : ''}` : '/');
	await page.goto(`${APP}${target}`, { waitUntil: 'domcontentloaded' });
	await page.locator(dedicated ? '#kzc-main-content' : '#kzc-staff-view #kzc-body')
		.waitFor({ state: 'visible', timeout: 20000 });
	// render-completion proof per surface — a dead view must not be captured
	// (sleep+shoot let the vOverview fragment crash ship as "populated" PNGs)
	if (surface.readySelector) {
		await page.locator(surface.readySelector).first().waitFor({ state: 'attached', timeout: 15000 });
	}
	await page.waitForTimeout(1200);
}


/* ── authenticated client portal ─────────────────────────────────────
 * One isolated two-org fixture per worker (portal-matrix-fixture.js):
 * real passwordless OTP login once, cookies re-injected per cell. The
 * multi-org identity always boots into the picker — exactly what the
 * portal-orgpick surface captures; every other surface picks its org
 * (empty state → the bare Beta org) and routes via the shell tabs. */
let portalFx = null;

async function visitPortal(page, surface, state) {
	if (state === 'error') {
		await page.route('**/portal/api/orgs/*/todo', (route) => route.fulfill({
			status: 500,
			contentType: 'application/json',
			body: JSON.stringify({ success: false, error: 'MX_ERROR', message: 'Matrix error-state fixture' }),
		}));
	}
	await page.context().addCookies(portalFx.cookies);
	await page.goto(`${APP}${surface.path}`, { waitUntil: 'domcontentloaded' });
	await page.locator('.kzc-orgpick__btn').first().waitFor({ state: 'visible', timeout: 20000 });
	if (!surface.view) {
		await page.waitForTimeout(600);
		return; // org picker is the surface itself
	}
	const orgName = state === 'empty' ? portalFx.orgs.empty.name : portalFx.orgs.populated.name;
	await page.locator('.kzc-orgpick__btn', { hasText: orgName }).click();
	await page.locator('#kzc-view h1').first().waitFor({ state: 'visible', timeout: 20000 });
	if (surface.view !== 'start') {
		const toggle = page.locator('#kzc-portal-nav-toggle');
		if (await toggle.isVisible().catch(() => false)) await toggle.click();
		await page.locator(`.kzc-nav__link[data-view="${surface.view}"]`).first().click();
	}
	if (surface.readySelector) {
		await page.locator(surface.readySelector).first().waitFor({ state: 'attached', timeout: 15000 });
	}
	await page.waitForTimeout(900);
}

test.describe('screenshot matrix', () => {
	test.beforeAll(async ({ browser }) => {
		if (!MANIFEST.surfaces.some((s) => s.portal)) return;
		portalFx = await portalFixture.setup(browser);
	});
	test.afterAll(async () => {
		if (portalFx) portalFixture.cleanup(portalFx.tag, portalFx.email);
	});
	for (const surface of MANIFEST.surfaces) {
		for (const state of surface.states) {
			for (const vp of MANIFEST.viewports) {
				test(`${surface.id} ${state} ${vp.name}`, async ({ page }) => {
					test.skip(surface.staff && !authed, 'no creds');
					test.skip(surface.portal && !portalFx, 'portal fixture unavailable (no database)');
					await page.setViewportSize({ width: vp.width, height: vp.height });
					if (surface.staff) {
						await visitStaff(page, surface);
					} else if (surface.portal) {
						await visitPortal(page, surface, state);
					} else {
						await page.goto(`${APP}${surface.path}`, { waitUntil: 'domcontentloaded' });
						await page.waitForTimeout(800);
					}
					await shot(page, `${MANIFEST.prefix}-${surface.id}-${state}-${vp.name}`);
				});
			}
		}
		if (surface.dark) {
			const state = surface.states[0];
			test(`${surface.id} ${state} desktop dark`, async ({ page }) => {
				test.skip(surface.staff && !authed, 'no creds');
				test.skip(surface.portal && !portalFx, 'portal fixture unavailable (no database)');
				await page.emulateMedia({ colorScheme: 'dark' });
				await page.setViewportSize({ width: 1280, height: 800 });
				if (surface.staff) {
					await visitStaff(page, surface);
				} else if (surface.portal) {
					await visitPortal(page, surface, state);
				} else {
					await page.goto(`${APP}${surface.path}`, { waitUntil: 'domcontentloaded' });
					await page.waitForTimeout(800);
				}
				await shot(page, `${MANIFEST.prefix}-${surface.id}-${state}-desktop-dark`);
			});
		}
	}
});
