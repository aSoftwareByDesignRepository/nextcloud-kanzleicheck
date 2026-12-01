<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Questionnaire send flow on the live instance: a first send creates the
 * form and notifies the client, a resend while open dedupes to the same
 * row (existing flag, no second mail, no pending kind), remind on an open
 * form reaches the notify path (throttled → pending kind), remind on a
 * submitted form is a 409 state guard, and unknown ids are uniform 404s.
 * Requires the dev stack + NC_ADMIN_* creds in tests/e2e/.env.
 */
final class FormSendFlowTest extends TestCase
{
	private static string $base;
	private static string $auth;
	private static array $skip = [];
	private static int $orgId = 0;
	private static int $identityId = 0;
	private static int $tplId = 0;
	private static array $formIds = [];
	private static string $clientEmail = '';

	public static function setUpBeforeClass(): void
	{
		$envFile = __DIR__ . '/../e2e/.env';
		$u = $p = $b = null;
		if (is_file($envFile)) {
			foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
				if (str_starts_with($line, 'NC_ADMIN_USER=')) { $u = substr($line, 14); }
				if (str_starts_with($line, 'NC_ADMIN_PASS=')) { $p = substr($line, 14); }
				if (str_starts_with($line, 'NC_BASE_URL=')) { $b = substr($line, 12); }
			}
		}
		if (empty($u) || empty($p)) {
			self::$skip = ['reason' => 'no NC_ADMIN_* creds in tests/e2e/.env'];
			return;
		}
		self::$base = rtrim(getenv('KZC_BASE') ?: ($b ?? 'http://localhost:8081'), '/');
		self::$auth = 'Basic ' . base64_encode("$u:$p");
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms');
		if ($r['status'] !== 200) {
			self::$skip = ['reason' => "staff API unreachable ({$r['status']})"];
		}
	}

	private static function http(string $method, string $path, ?array $body = null): array
	{
		$ch = curl_init(self::$base . $path);
		curl_setopt_array($ch, [
			CURLOPT_RETURNTRANSFER => true,
			CURLOPT_CUSTOMREQUEST => $method,
			CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: ' . self::$auth],
			CURLOPT_TIMEOUT => 20,
		]);
		if ($body !== null) {
			curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
		}
		$raw = curl_exec($ch);
		$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
		$json = json_decode((string)$raw, true);
		return ['status' => $status, 'json' => is_array($json) ? $json : null, 'raw' => (string)$raw];
	}

	private static function db(string $sql): string
	{
		static $pdo = null;
		$pdo ??= new \PDO(
			getenv('KZC_DB_DSN') ?: 'mysql:host=' . (getenv('KZC_DB_HOST') ?: 'mariadb')
				. ';dbname=' . (getenv('KZC_DB_NAME') ?: 'nextcloud'),
			getenv('KZC_DB_USER') ?: 'nextcloud',
			getenv('KZC_DB_PASSWORD') ?: 'nextcloud_password',
			[\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]
		);
		if (str_starts_with(strtoupper(ltrim($sql)), 'SELECT')) {
			$row = $pdo->query($sql)->fetch(\PDO::FETCH_NUM);
			if ($row === false) {
				return '';
			}
			return implode("\t", array_map(fn($v) => $v === null ? 'NULL' : (string)$v, $row));
		}
		$pdo->exec($sql);
		return '';
	}

	private function need(): void
	{
		if (self::$skip !== []) {
			$this->markTestSkipped(self::$skip['reason']);
		}
	}

	public static function tearDownAfterClass(): void
	{
		foreach (self::$formIds as $id) {
			self::db("DELETE FROM oc_kzc_form_ans WHERE form_id={$id};");
			self::db("DELETE FROM oc_kzc_form WHERE id={$id};");
		}
		if (self::$orgId > 0) {
			self::db("DELETE FROM oc_kzc_member WHERE org_id=" . self::$orgId . ";");
			self::db("DELETE FROM oc_kzc_notify WHERE org_id=" . self::$orgId . ";");
			self::db("DELETE FROM oc_kzc_mail_outbox WHERE idem_key LIKE 'notice:%:" . self::$orgId . ":%';");
			self::db("DELETE FROM oc_kzc_org WHERE id=" . self::$orgId . ";");
		}
		if (self::$tplId > 0) {
			self::db("DELETE FROM oc_kzc_form_tpl WHERE id=" . self::$tplId . ";");
		}
		if (self::$identityId > 0) {
			self::db("DELETE FROM oc_kzc_identity WHERE id=" . self::$identityId . ";");
		}
	}

	public function testSeedFixtureChain(): void
	{
		$this->need();
		self::$clientEmail = 'fsend-' . uniqid() . '@t.invalid';
		self::db("DELETE FROM oc_kzc_member WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='FSEND-1');
DELETE FROM oc_kzc_form WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='FSEND-1');
DELETE FROM oc_kzc_notify WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='FSEND-1');
DELETE FROM oc_kzc_org WHERE ref='FSEND-1';
DELETE FROM oc_kzc_identity WHERE email='" . self::$clientEmail . "';
DELETE FROM oc_kzc_form_tpl WHERE name='FSEND Fixture Tpl';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('FormSend Fixture','FSEND-1','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_identity (email,display_name,status,locale,created_at) VALUES ('" . self::$clientEmail . "','FSend Client','active','de',NOW());
INSERT INTO oc_kzc_member (identity_id,org_id,role,created_at,created_by) SELECT i.id,o.id,'member',NOW(),'system:test' FROM oc_kzc_identity i, oc_kzc_org o WHERE i.email='" . self::$clientEmail . "' AND o.ref='FSEND-1';
INSERT INTO oc_kzc_form_tpl (name,fields_json,created_by,created_at) VALUES ('FSEND Fixture Tpl','[{\"key\":\"firma\",\"type\":\"short_text\",\"label\":\"Firma\",\"required\":true}]','system:test',NOW());");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='FSEND-1'");
		self::$identityId = (int)self::db("SELECT id FROM oc_kzc_identity WHERE email='" . self::$clientEmail . "'");
		self::$tplId = (int)self::db("SELECT id FROM oc_kzc_form_tpl WHERE name='FSEND Fixture Tpl'");
		$this->assertGreaterThan(0, self::$orgId);
		$this->assertGreaterThan(0, self::$identityId);
		$this->assertGreaterThan(0, self::$tplId);
	}

	/** @depends testSeedFixtureChain */
	public function testFirstSendCreatesAndMails(): int
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms', ['orgId' => self::$orgId, 'tplId' => self::$tplId]);
		$this->assertSame(201, $r['status'], $r['raw']);
		$this->assertNotEmpty($r['json']['data']['form']['id'] ?? null);
		$this->assertFalse($r['json']['data']['existing'] ?? true);
		$id = (int)$r['json']['data']['form']['id'];
		self::$formIds[] = $id;
		$this->assertSame(
			self::$orgId . "\t" . self::$tplId . "\topen",
			self::db("SELECT org_id,tpl_id,state FROM oc_kzc_form WHERE id={$id}")
		);
		// fresh identity → first mail claims the slot → real outbox row
		$mail = self::db("SELECT kind,state FROM oc_kzc_mail_outbox WHERE idem_key LIKE 'notice:" . self::$identityId . ":" . self::$orgId . ":%' ORDER BY id DESC LIMIT 1");
		$this->assertStringStartsWith('notice', $mail, 'send must enqueue a notice mail');
		$this->assertStringContainsString('"what":"form"',
			self::db("SELECT params_json FROM oc_kzc_mail_outbox WHERE idem_key LIKE 'notice:" . self::$identityId . ":" . self::$orgId . ":%' ORDER BY id DESC LIMIT 1"));
		return $id;
	}

	/** @depends testFirstSendCreatesAndMails */
	public function testResendDedupesAndDoesNotRemail(int $formId): void
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms', ['orgId' => self::$orgId, 'tplId' => self::$tplId]);
		$this->assertSame(200, $r['status'], $r['raw']);
		$this->assertSame($formId, (int)($r['json']['data']['form']['id'] ?? 0));
		$this->assertTrue($r['json']['data']['existing'] ?? false);
		$this->assertSame('1', self::db("SELECT COUNT(*) FROM oc_kzc_form WHERE org_id=" . self::$orgId . " AND tpl_id=" . self::$tplId . " AND state='open'"));
		// deduped resend must not mail at all — neither a new outbox row nor
		// a pending kind
		$this->assertSame('1', self::db("SELECT COUNT(*) FROM oc_kzc_mail_outbox WHERE idem_key LIKE 'notice:" . self::$identityId . ":" . self::$orgId . ":%'"));
		$this->assertStringNotContainsString('form',
			self::db("SELECT COALESCE(pending_kinds,'') FROM oc_kzc_notify WHERE identity_id=" . self::$identityId . " AND org_id=" . self::$orgId));
	}

	/** @depends testResendDedupesAndDoesNotRemail */
	public function testRemindOnOpenFormReachesNotifyPath(): void
	{
		$this->need();
		$formId = (int)self::db("SELECT id FROM oc_kzc_form WHERE org_id=" . self::$orgId . " AND state='open' LIMIT 1");
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms/' . $formId . '/remind');
		$this->assertSame(200, $r['status'], $r['raw']);
		$this->assertTrue($r['json']['data']['reminded'] ?? false);
		// the mail slot is still inside the throttle window → the remind lands
		// as a pending kind instead of a second immediate mail
		$this->assertStringContainsString('form',
			self::db("SELECT COALESCE(pending_kinds,'') FROM oc_kzc_notify WHERE identity_id=" . self::$identityId . " AND org_id=" . self::$orgId));
	}

	/** @depends testRemindOnOpenFormReachesNotifyPath */
	public function testRemindOnSubmittedFormIs409(): void
	{
		$this->need();
		$formId = (int)self::db("SELECT id FROM oc_kzc_form WHERE org_id=" . self::$orgId . " LIMIT 1");
		self::db("UPDATE oc_kzc_form SET state='submitted', submitted_at=NOW(), submitted_by='portal:test' WHERE id={$formId}");
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms/' . $formId . '/remind');
		$this->assertSame(409, $r['status'], $r['raw']);
		$this->assertSame('FORM_NOT_OPEN', $r['json']['error'] ?? '');
	}

	/** @depends testSeedFixtureChain */
	public function testRemindUnknownFormIs404(): void
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms/99999999/remind');
		$this->assertSame(404, $r['status']);
	}

	/** @depends testSeedFixtureChain */
	public function testSendUnknownTemplateIs404(): void
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms', ['orgId' => self::$orgId, 'tplId' => 99999999]);
		$this->assertSame(404, $r['status']);
	}

	/** @depends testSeedFixtureChain */
	public function testSendUnknownOrgIs404(): void
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms', ['orgId' => 99999999, 'tplId' => self::$tplId]);
		$this->assertSame(404, $r['status']);
	}
}
