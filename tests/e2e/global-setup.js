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
const fs = require('fs');
const path = require('path');
const { login, hasCreds, creds, BASE } = require('./helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const COMPOSE_ROOT = path.resolve(__dirname, '../../');
const DOOR_ORIG_FILE = path.resolve(__dirname, '../../test-results/.kzc-e2e-door-orig.json');
const DOOR_KEYS = ['door_restricted', 'allowed_groups', 'allowed_users', 'app_admins'];

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	return (r.stdout || '').trim();
}

function sqlEsc(s) {
	return String(s).replace(/\\/g, '\\\\').replace(/'/g, "''");
}

/* Run-user privileges. The shared creds (NC_ADMIN_USER) must satisfy gates
 * layered on plain login: app_admins for requireAdmin() staff APIs (seat
 * ensure 403s without it) and the NC admin group for isSystemAdmin surfaces
 * (transfer replace radio + preview both refuse non-sysadmins). Provisioned
 * before the door snapshot so the captured orig state already includes them
 * and teardown restores a working env. */
function ensureRunUserPrivileges() {
	const uid = sqlEsc(creds().username);
	db(`INSERT IGNORE INTO oc_group_user (gid,uid) VALUES ('admin','${uid}')`);
	const raw = db("SELECT configvalue FROM oc_appconfig WHERE appid='kanzleicheck' AND configkey='app_admins'");
	let admins = [];
	try { admins = JSON.parse(raw || '[]'); } catch { admins = []; }
	if (!Array.isArray(admins)) admins = [];
	if (!admins.includes(creds().username)) {
		admins.push(creds().username);
		db(`UPDATE oc_appconfig SET configvalue='${sqlEsc(JSON.stringify(admins))}' WHERE appid='kanzleicheck' AND configkey='app_admins'`);
	}
}

/* The docs root can live in any NC folder — including a private home dir
 * (share mounts are a supported target). Signed-in staff reach it only when
 * it's shared to them: getById filters mounts to the caller, so an unshared
 * private root 503s every docs surface for them. Guest paths resolve
 * unfiltered, which is why guest uploads alone can't expose this. */
function ensureDocsRootShare() {
	const rootId = parseInt(db("SELECT configvalue FROM oc_appconfig WHERE appid='kanzleicheck' AND configkey='docs_root_id'"), 10);
	if (!(rootId > 0)) return;
	const meta = db(`SELECT s.id,f.name FROM oc_filecache f JOIN oc_storages s ON s.numeric_id=f.storage WHERE f.fileid=${rootId} LIMIT 1`).split('\t');
	const m = /^home::(.+)$/.exec(meta[0] || '');
	if (!m || !meta[1]) return; // non-home storage mounts resolve differently
	const owner = sqlEsc(m[1]);
	const target = sqlEsc('/' + meta[1]);
	for (const uid of [creds().username, 'kzc_atlas_staff']) {
		db(`INSERT INTO oc_share (share_type,share_with,uid_owner,uid_initiator,item_type,item_source,item_target,file_source,file_target,permissions,stime,accepted)
SELECT 0,'${sqlEsc(uid)}','${owner}','${owner}','folder','${rootId}','${rootId}',${rootId},'${target}',31,UNIX_TIMESTAMP(),1
FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM oc_share WHERE share_type=0 AND share_with='${sqlEsc(uid)}' AND file_source=${rootId})`);
	}
}

/* Access-door fixture. The suite's nonstaff deny legs (craft-web, settings-
 * about) assume a restricted door where the plain NC fixture user is not
 * admitted, while tw-fm-nonadmin-live exercises the non-admin staff user
 * kzc_atlas_staff. An open door legitimately admits every signed-in NC user
 * as staff (AccessDoorService), so leaving the shared instance's current
 * door state untouched makes those tests flip with whatever a previous run
 * left behind. Pin the fixture for the run and restore it in globalTeardown. */
async function ensureDoorFixture() {
	fs.mkdirSync(path.dirname(DOOR_ORIG_FILE), { recursive: true });
	// Keep the pre-suite snapshot across killed/aborted runs: if an earlier
	// run was killed before globalTeardown, overwriting this file would
	// capture our own restricted fixture as the "original" state.
	let orig = null;
	if (fs.existsSync(DOOR_ORIG_FILE)) {
		try { orig = JSON.parse(fs.readFileSync(DOOR_ORIG_FILE, 'utf8')); } catch { orig = null; }
	}
	if (!orig) {
		orig = {};
		for (const key of DOOR_KEYS) {
			const row = db(`SELECT configvalue FROM oc_appconfig WHERE appid='kanzleicheck' AND configkey='${key}'`);
			orig[key] = row === '' ? null : row;
		}
		fs.writeFileSync(DOOR_ORIG_FILE, JSON.stringify(orig));
	}
	let users = [];
	try { users = JSON.parse(orig.allowed_users || '[]'); } catch { users = []; }
	if (!Array.isArray(users)) users = [];
	// the run user must pass the restricted door for every staff leg — merge it
	// like kzc_atlas_staff so a stale orig snapshot cannot whitelist it away
	for (const uid of ['kzc_atlas_staff', creds().username]) {
		if (!users.includes(uid)) users.push(uid);
	}
	db(`UPDATE oc_appconfig SET configvalue='1' WHERE appid='kanzleicheck' AND configkey='door_restricted';
UPDATE oc_appconfig SET configvalue='${sqlEsc(JSON.stringify(users))}' WHERE appid='kanzleicheck' AND configkey='allowed_users';`);
	// OC\AppConfig caches the app config blob in APCu for 3 seconds; DB writes
	// are not visible to web requests until the TTL lapses (NC35 dev footgun).
	await new Promise((r) => setTimeout(r, 3500));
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
	ensureRunUserPrivileges();
	ensureDocsRootShare();
	ensureUploadStates();
	ensureStaffListFixtures();
	await ensureDoorFixture();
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
