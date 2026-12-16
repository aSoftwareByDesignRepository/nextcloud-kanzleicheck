// @ts-check
/**
 * Isolated authenticated-portal fixture for capture-screenshot-matrix.spec.js.
 *
 * Seeds one portal identity linked to two throwaway orgs per run:
 *   MX Alpha <tag> — populated: conversation, visible tasks, open/delivered
 *                    request items, an open form, sent uploads, one device,
 *                    enabled intake, booking URL
 *   MX Beta <tag>  — bare: conversation only, so every section renders its
 *                    honest empty state
 *
 * Login is the real passwordless flow (send → OTP out of the mail outbox →
 * verify); the returned session cookies are re-injected into each matrix
 * cell's fresh browser context, so the whole grid pays exactly one OTP
 * round-trip against the shared AnonRateLimit budget.
 *
 * All rows are keyed by the unique run tag and removed in cleanup() — the
 * fixture never touches the shared staff/atlas orgs.
 */
const { spawnSync } = require('child_process');
const { createHash } = require('crypto');
const path = require('path');
const { BASE } = require('../tests/e2e/helpers/auth.js');

const APP = '/index.php/apps/kanzleicheck';
const COMPOSE_ROOT = path.resolve(__dirname, '../../..');

function db(sql) {
	const r = spawnSync('docker', ['compose', 'exec', '-T', 'mariadb', 'mariadb',
		'-unextcloud', '-p' + (process.env.KZC_DB_PASSWORD || 'nextcloud_password'), 'nextcloud', '-N', '-e', sql],
	{ cwd: COMPOSE_ROOT, encoding: 'utf8', timeout: 60_000 });
	if (r.error) throw r.error;
	return (r.stdout || '').trim();
}

function q1(sql) {
	return db(sql).split('\n')[0].trim();
}

function dbAvailable() {
	try {
		return q1('SELECT 1') === '1';
	} catch {
		return false;
	}
}

async function readOtp(email, tries = 40) {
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

async function portalLogin(page, email) {
	await page.goto(`${APP}/portal/login`, { waitUntil: 'domcontentloaded' });
	await page.locator('#kzc-send-form').waitFor({ state: 'visible', timeout: 15000 });
	await page.locator('#kzc-email').fill(email);
	await page.locator('#kzc-send-btn').click();
	await page.locator('#kzc-verify-form').waitFor({ state: 'visible', timeout: 15000 });
	await page.locator('#kzc-code').fill(await readOtp(email));
	// 6-digit input auto-submits — clicking again would burn the shared
	// /portal/api/auth/verify AnonRateLimit budget a second time. The success
	// wait must pin the exact app path: a '**/portal**' glob already matches
	// /portal/login itself and returns before the verify XHR lands (the
	// session cookies would be captured empty).
	await page.waitForURL((u) => /\/apps\/kanzleicheck\/portal\/?$/.test(u.pathname), { timeout: 20000 });
}

function seed(tag, email, nameA, nameB) {
	db(`INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,book_url,created_by,created_at,updated_at) VALUES ` +
		`('${nameA}','MXPA-${tag}','company','active',0,'https://booking.example.invalid/${tag}','kzc_mx_matrix',NOW(),NOW()),` +
		`('${nameB}','MXPB-${tag}','company','active',0,NULL,'kzc_mx_matrix',NOW(),NOW())`);
	db(`INSERT INTO oc_kzc_identity (email,display_name,status,created_at) VALUES ` +
		`('${email}','Matrix Client ${tag}','active',NOW())`);
	const idA = q1(`SELECT id FROM oc_kzc_org WHERE ref='MXPA-${tag}'`);
	const idB = q1(`SELECT id FROM oc_kzc_org WHERE ref='MXPB-${tag}'`);
	const ident = q1(`SELECT id FROM oc_kzc_identity WHERE email='${email}'`);
	if (!/^\d+$/.test(idA) || !/^\d+$/.test(idB) || !/^\d+$/.test(ident)) {
		throw new Error(`portal matrix fixture seed failed: orgA=${idA} orgB=${idB} ident=${ident}`);
	}
	db(`INSERT INTO oc_kzc_member (identity_id,org_id,role,created_at,created_by) VALUES ` +
		`(${ident},${idA},'member',NOW(),'kzc_mx_matrix'),(${ident},${idB},'member',NOW(),'kzc_mx_matrix')`);
	db(`INSERT INTO oc_kzc_conv (org_id,state,created_at) VALUES (${idA},'open',NOW()),(${idB},'open',NOW())`);
	const convA = q1(`SELECT id FROM oc_kzc_conv WHERE org_id=${idA}`);
	db(`INSERT INTO oc_kzc_message (conv_id,author,author_kind,body,created_at) VALUES ` +
		`(${convA},'kzc_atlas_e2e','staff','Your November documents look complete - we start the review tomorrow.',NOW()),` +
		`(${convA},'portal:${ident}','client','Thank you - I will upload the missing receipt today.',NOW())`);
	db(`UPDATE oc_kzc_conv SET last_message_at=(SELECT MAX(created_at) FROM oc_kzc_message WHERE conv_id=${convA}) WHERE id=${convA}`);
	db(`INSERT INTO oc_kzc_task (org_id,title,note,status,priority,due_date,done_at,portal_visibility,revision,created_by,assignee,created_at,updated_at) VALUES ` +
		`(${idA},'Annual statements 2025','Preparing the draft for review','in_progress','high','2026-12-20',NULL,'status',1,'kzc_atlas_e2e','kzc_atlas_e2e',NOW(),NOW()),` +
		`(${idA},'VAT return November',NULL,'new','normal',NULL,NULL,'status',1,'kzc_atlas_e2e',NULL,NOW(),NOW()),` +
		`(${idA},'Payroll November','Sent to the tax office','done','normal','2026-12-05',NOW(),'status',1,'kzc_atlas_e2e','kzc_atlas_e2e',NOW(),NOW())`);
	db(`INSERT INTO oc_kzc_req (org_id,title,note,deadline,state,created_by,created_at) VALUES ` +
		`(${idA},'Documents November 2026','Monthly closing','2026-12-31','open','kzc_atlas_e2e',NOW())`);
	const reqId = q1(`SELECT id FROM oc_kzc_req WHERE org_id=${idA} AND title='Documents November 2026'`);
	db(`INSERT INTO oc_kzc_req_item (req_id,position,label,hint,kind,state,delivered_by,delivered_at) VALUES ` +
		`(${reqId},1,'Receipts November','A scan or photo is fine','upload','open',NULL,NULL),` +
		`(${reqId},2,'Confirm the contract draft',NULL,'confirm','open',NULL,NULL),` +
		`(${reqId},3,'Bank statement October',NULL,'upload','delivered','portal:${ident}',NOW())`);
	db(`INSERT INTO oc_kzc_form_tpl (name,fields_json,created_by,created_at) VALUES ` +
		`('Matrix questionnaire ${tag}','[{"key":"vat","label":"VAT ID","type":"short_text","required":true}]','kzc_atlas_e2e',NOW())`);
	const tplId = q1(`SELECT id FROM oc_kzc_form_tpl WHERE name='Matrix questionnaire ${tag}'`);
	db(`INSERT INTO oc_kzc_form (org_id,tpl_id,state,created_at) VALUES (${idA},${tplId},'open',NOW())`);
	db(`INSERT INTO oc_kzc_upload (org_id,uploader,file_id,file_name,size_bytes,sha256,source,state,created_at,integrity) VALUES ` +
		`(${idA},'portal:${ident}',0,'matrix-receipt-${tag}.txt',128,SHA2(CONCAT('mxa','${tag}'),256),'portal','neu',NOW(),'ok'),` +
		`(${idA},'portal:${ident}',0,'matrix-invoice-${tag}.pdf',48211,SHA2(CONCAT('mxb','${tag}'),256),'portal','eingesehen',NOW(),'ok')`);
	db(`INSERT INTO oc_kzc_device (identity_id,token_hash,device_name,platform,created_at,last_used_at,abs_expires_at) VALUES ` +
		`(${ident},SHA2(CONCAT('dev','${tag}'),256),'Matrix Pixel 8','android',NOW(),NOW(),DATE_ADD(NOW(),INTERVAL 90 DAY))`);
	db(`INSERT INTO oc_kzc_intake (org_id,enabled,token_hash,rotated_at) VALUES ` +
		`(${idA},1,SHA2(CONCAT('int','${tag}'),256),NOW())`);
	return { idA: parseInt(idA, 10), idB: parseInt(idB, 10), ident: parseInt(ident, 10) };
}

function cleanup(tag, email) {
	const refs = `('MXPA-${tag}','MXPB-${tag}')`;
	const stmts = [
		`DELETE m FROM oc_kzc_message m JOIN oc_kzc_conv c ON m.conv_id=c.id JOIN oc_kzc_org o ON c.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE c FROM oc_kzc_conv c JOIN oc_kzc_org o ON c.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE t FROM oc_kzc_task t JOIN oc_kzc_org o ON t.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE ri FROM oc_kzc_req_item ri JOIN oc_kzc_req r ON ri.req_id=r.id JOIN oc_kzc_org o ON r.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE r FROM oc_kzc_req r JOIN oc_kzc_org o ON r.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE f FROM oc_kzc_form f JOIN oc_kzc_org o ON f.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE u FROM oc_kzc_upload u JOIN oc_kzc_org o ON u.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE a FROM oc_kzc_approval a JOIN oc_kzc_org o ON a.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE ia FROM oc_kzc_intake ia JOIN oc_kzc_org o ON ia.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE mm FROM oc_kzc_member mm JOIN oc_kzc_org o ON mm.org_id=o.id WHERE o.ref IN ${refs}`,
		`DELETE mm FROM oc_kzc_member mm JOIN oc_kzc_identity i ON mm.identity_id=i.id WHERE i.email='${email}'`,
		`DELETE d FROM oc_kzc_device d JOIN oc_kzc_identity i ON d.identity_id=i.id WHERE i.email='${email}'`,
		`DELETE s FROM oc_kzc_session s JOIN oc_kzc_identity i ON s.identity_id=i.id WHERE i.email='${email}'`,
		`DELETE n FROM oc_kzc_notify n JOIN oc_kzc_identity i ON n.identity_id=i.id WHERE i.email='${email}'`,
		`DELETE FROM oc_kzc_otp WHERE email='${email}'`,
		`DELETE FROM oc_kzc_mail_outbox WHERE to_hash='${createHash('sha256').update(email).digest('hex')}'`,
		`DELETE FROM oc_kzc_identity WHERE email='${email}'`,
		`DELETE FROM oc_kzc_form_tpl WHERE name='Matrix questionnaire ${tag}'`,
		`DELETE FROM oc_kzc_org WHERE ref IN ${refs}`,
	];
	for (const sql of stmts) {
		try { db(sql); } catch { /* best-effort teardown — rows are tag-scoped */ }
	}
}

/**
 * Seed + real OTP login. Returns { tag, email, cookies, orgs } or null when
 * the dev instance database is not reachable (cells skip honestly then).
 */
async function setup(browser) {
	if (!dbAvailable()) return null;
	const tag = `mx${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
	const email = `kzc-mxportal-${tag}@test.invalid`;
	const nameA = `MX Alpha ${tag}`;
	const nameB = `MX Beta ${tag}`;
	seed(tag, email, nameA, nameB);
	try {
		const page = await browser.newPage({ baseURL: BASE });
		await portalLogin(page, email);
		// The two-org fixture must boot into the picker — this wait proves the
		// whole chain (session cookie accepted, identity resolved, both orgs
		// returned) before the cookies are trusted for the matrix grid.
		await page.locator('.kzc-orgpick__btn').first().waitFor({ state: 'visible', timeout: 20000 });
		const cookies = await page.context().cookies();
		await page.close();
		return {
			tag, email, cookies,
			orgs: {
				populated: { name: nameA },
				empty: { name: nameB },
			},
		};
	} catch (e) {
		cleanup(tag, email);
		throw e;
	}
}

module.exports = { setup, cleanup, dbAvailable };
