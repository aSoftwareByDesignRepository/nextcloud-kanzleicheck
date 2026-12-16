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
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	return (r.stdout || '').trim();
}

/* Upload states are forward-only (neu → eingesehen → abgelegt) and abgelegt is
 * terminal: manual verification and past runs drain the queue permanently.
 * Normalize once per suite so the uploads spec and the staff-uploads
 * screenshot-matrix cells never run against an empty open set or archive. */
function ensureUploadStates() {
	// joins oc_kzc_org + excludes source='chat': the queue API hides uploads
	// of deleted orgs and chat attachments are message-bound — invariants
	// must maintain rows the UI can actually render
	const queue = "FROM oc_kzc_upload u JOIN oc_kzc_org o ON o.id=u.org_id WHERE u.source!='chat'";
	const open = parseInt(db(`SELECT COUNT(*) ${queue} AND u.state IN ('neu','eingesehen')`), 10);
	if (open < 2) {
		db(`UPDATE oc_kzc_upload u JOIN oc_kzc_org o ON o.id=u.org_id SET u.state='neu', u.reviewed_by=NULL, u.reviewed_at=NULL WHERE u.source!='chat' AND u.state='abgelegt' ORDER BY u.id DESC LIMIT 2`);
		db(`UPDATE oc_kzc_upload u JOIN oc_kzc_org o ON o.id=u.org_id SET u.state='eingesehen', u.reviewed_by='kzc_atlas_e2e', u.reviewed_at=NOW() WHERE u.source!='chat' AND u.state='neu' ORDER BY u.id DESC LIMIT 1`);
	}
	const done = parseInt(db(`SELECT COUNT(*) ${queue} AND u.state='abgelegt'`), 10);
	if (done < 1) {
		db(`UPDATE oc_kzc_upload u JOIN oc_kzc_org o ON o.id=u.org_id SET u.state='abgelegt', u.reviewed_by='kzc_atlas_e2e', u.reviewed_at=NOW() WHERE u.source!='chat' AND u.state IN ('neu','eingesehen') ORDER BY u.id DESC LIMIT 1`);
	}
}

/* Staff requests/inbox evidence needs rows joined to a live org. CSV/import
 * probes used to leave open requests and chat rows behind org ids that were
 * later deleted; the API correctly filtered those orphans out and every
 * "populated" surface degenerated into an empty state. Keep one deterministic
 * marker fixture instead of weakening the rendered-surface selectors. */
function ensureStaffListFixtures() {
	const orgId = parseInt(db("SELECT id FROM oc_kzc_org WHERE state='active' ORDER BY id LIMIT 1"), 10);
	if (!orgId) return;
	const validOpen = parseInt(db("SELECT COUNT(*) FROM oc_kzc_req r JOIN oc_kzc_org o ON o.id=r.org_id WHERE r.state='open'"), 10);
	if (!validOpen) {
		const existing = parseInt(db("SELECT id FROM oc_kzc_req WHERE title='ATLAS-E2E-REQUEST-FIXTURE' ORDER BY id LIMIT 1"), 10);
		if (existing) {
			db(`UPDATE oc_kzc_req SET org_id=${orgId},state='open',closed_at=NULL WHERE id=${existing}`);
		} else {
			db(`INSERT INTO oc_kzc_req (org_id,title,note,deadline,state,created_by,created_at) VALUES (${orgId},'ATLAS-E2E-REQUEST-FIXTURE','deterministic e2e populated-row fixture','2026-12-31','open','kzc_atlas_e2e',NOW())`);
		}
		const reqId = parseInt(db("SELECT id FROM oc_kzc_req WHERE title='ATLAS-E2E-REQUEST-FIXTURE' ORDER BY id LIMIT 1"), 10);
		if (reqId && !parseInt(db(`SELECT COUNT(*) FROM oc_kzc_req_item WHERE req_id=${reqId}`), 10)) {
			db(`INSERT INTO oc_kzc_req_item (req_id,position,label,hint,kind,state) VALUES (${reqId},1,'E2E fixture document','deterministic populated-row fixture','upload','open')`);
		}
	}
	let convId = parseInt(db(`SELECT id FROM oc_kzc_conv WHERE org_id=${orgId} LIMIT 1`), 10);
	if (!convId) {
		db(`INSERT INTO oc_kzc_conv (org_id,state,created_at) VALUES (${orgId},'open',NOW())`);
		convId = parseInt(db(`SELECT id FROM oc_kzc_conv WHERE org_id=${orgId} LIMIT 1`), 10);
	}
	if (convId && !parseInt(db(`SELECT COUNT(*) FROM oc_kzc_message WHERE conv_id=${convId} AND body='ATLAS-E2E-CONVERSATION-FIXTURE'`), 10)) {
		db(`INSERT INTO oc_kzc_message (conv_id,author,author_kind,body,created_at) VALUES (${convId},'system:e2e','client','ATLAS-E2E-CONVERSATION-FIXTURE',NOW())`);
	}
	if (convId) {
		db(`UPDATE oc_kzc_conv SET state='open',last_message_at=(SELECT MAX(created_at) FROM oc_kzc_message WHERE conv_id=${convId}) WHERE id=${convId}`);
	}
}

async function globalSetup() {
	if (!hasCreds()) {
		return;
	}
	ensureUploadStates();
	ensureStaffListFixtures();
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
