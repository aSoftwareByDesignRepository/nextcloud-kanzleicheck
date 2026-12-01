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
const { spawnSync } = require('child_process');
const path = require('path');
const { login, hasCreds, creds, BASE } = require('./helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const COMPOSE_ROOT = path.resolve(__dirname, '../../');

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-pnextcloud_password', 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	return (r.stdout || '').trim();
}

/* Upload states are forward-only (neu → eingesehen → abgelegt) and abgelegt is
 * terminal: manual verification and past runs drain the queue permanently.
 * Normalize once per suite so the uploads spec and the staff-uploads
 * screenshot-matrix cells never run against an empty open set or archive. */
function ensureUploadStates() {
	const open = parseInt(db("SELECT COUNT(*) FROM oc_kzc_upload WHERE state IN ('neu','eingesehen')"), 10);
	if (open < 2) {
		db("UPDATE oc_kzc_upload SET state='neu', reviewed_by=NULL, reviewed_at=NULL WHERE state='abgelegt' ORDER BY id DESC LIMIT 2");
		db("UPDATE oc_kzc_upload SET state='eingesehen', reviewed_by='kzc_atlas_e2e', reviewed_at=NOW() WHERE state='neu' ORDER BY id DESC LIMIT 1");
	}
	const done = parseInt(db("SELECT COUNT(*) FROM oc_kzc_upload WHERE state='abgelegt'"), 10);
	if (done < 1) {
		db("UPDATE oc_kzc_upload SET state='abgelegt', reviewed_by='kzc_atlas_e2e', reviewed_at=NOW() WHERE state IN ('neu','eingesehen') ORDER BY id DESC LIMIT 1");
	}
}

async function globalSetup() {
	if (!hasCreds()) {
		return;
	}
	ensureUploadStates();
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
