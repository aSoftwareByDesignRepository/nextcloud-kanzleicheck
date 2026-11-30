// @ts-check
/**
 * Fixture invariant: the shared e2e admin must hold a mobile seat. Every
 * basic-auth seed call (POST /api/portal/orgs, …) routes through
 * CompanionSeatMiddleware and fails 402 NO_MOBILE_SEAT without one — and
 * the same gate blocks assignSeat itself, so basic auth cannot self-heal.
 * Session auth (UI login → cookies in page.request) is not companion-gated,
 * so this logs in once and seats the fixture user if the row is missing.
 */
const { chromium } = require('@playwright/test');
const { login, hasCreds, creds, BASE } = require('./helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';

async function globalSetup() {
	if (!hasCreds()) {
		return;
	}
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ baseURL: BASE });
		await login(page, creds());
		const res = await page.request.get(`${APP}/api/portal/seats`);
		const seats = ((await res.json()).data || {}).seats || [];
		const uid = creds().username;
		if (!seats.some((s) => s.uid === uid)) {
			const r = await page.request.post(`${APP}/api/portal/seats`, { data: { uid } });
			if (!r.ok()) {
				throw new Error(`e2e globalSetup: seat ensure for ${uid} failed with HTTP ${r.status()}`);
			}
		}
	} finally {
		await browser.close();
	}
}

module.exports = globalSetup;
