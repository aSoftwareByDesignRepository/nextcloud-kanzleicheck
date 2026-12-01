<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Template row actions on the live instance: PUT/DELETE
 * /api/portal/form-templates/{id} — name always editable, field schema
 * frozen once a sent form references the template (409 TEMPLATE_IN_USE,
 * identical re-send stays a no-op), delete refused while in use, uniform
 * 404s for unknown ids, sentCount in the list payload.
 * Requires the dev stack + NC_ADMIN_* creds in tests/e2e/.env.
 */
final class FormTemplateActionsTest extends TestCase
{
	private static string $base;
	private static string $auth;
	private static array $skip = [];
	private static int $orgId = 0;
	private static int $identityId = 0;
	private static int $tplId = 0;
	private static int $tplId2 = 0;
	private static int $formId = 0;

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
		if (self::$formId > 0) {
			self::db("DELETE FROM oc_kzc_form_ans WHERE form_id=" . self::$formId . ";");
			self::db("DELETE FROM oc_kzc_form WHERE id=" . self::$formId . ";");
		}
		foreach ([self::$tplId, self::$tplId2] as $id) {
			if ($id > 0) {
				self::db("DELETE FROM oc_kzc_form_tpl WHERE id={$id};");
			}
		}
		if (self::$orgId > 0) {
			self::db("DELETE FROM oc_kzc_member WHERE org_id=" . self::$orgId . ";");
			self::db("DELETE FROM oc_kzc_notify WHERE org_id=" . self::$orgId . ";");
			self::db("DELETE FROM oc_kzc_org WHERE id=" . self::$orgId . ";");
		}
		if (self::$identityId > 0) {
			self::db("DELETE FROM oc_kzc_identity WHERE id=" . self::$identityId . ";");
		}
	}

	private static function templateRow(int $id): ?array
	{
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/form-templates');
		foreach (($r['json']['data']['templates'] ?? []) as $t) {
			if ((int)($t['id'] ?? 0) === $id) {
				return $t;
			}
		}
		return null;
	}

	public function testSeedFixtureChain(): void
	{
		$this->need();
		$email = 'ftpl-' . uniqid() . '@t.invalid';
		self::db("DELETE FROM oc_kzc_member WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='FTPL-1');
DELETE FROM oc_kzc_form WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='FTPL-1');
DELETE FROM oc_kzc_org WHERE ref='FTPL-1';
DELETE FROM oc_kzc_identity WHERE email='{$email}';
DELETE FROM oc_kzc_form_tpl WHERE name='FTPL Fixture Tpl';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('FormTpl Fixture','FTPL-1','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_identity (email,display_name,status,locale,created_at) VALUES ('{$email}','FTpl Client','active','de',NOW());
INSERT INTO oc_kzc_member (identity_id,org_id,role,created_at,created_by) SELECT i.id,o.id,'member',NOW(),'system:test' FROM oc_kzc_identity i, oc_kzc_org o WHERE i.email='{$email}' AND o.ref='FTPL-1';
INSERT INTO oc_kzc_form_tpl (name,fields_json,created_by,created_at) VALUES ('FTPL Fixture Tpl','[{\"key\":\"firma\",\"type\":\"short_text\",\"label\":\"Firma\",\"required\":true,\"options\":[],\"showIf\":null,\"min\":null,\"max\":null}]','system:test',NOW());");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='FTPL-1'");
		self::$identityId = (int)self::db("SELECT id FROM oc_kzc_identity WHERE email='{$email}'");
		self::$tplId = (int)self::db("SELECT id FROM oc_kzc_form_tpl WHERE name='FTPL Fixture Tpl'");
		$this->assertGreaterThan(0, self::$orgId);
		$this->assertGreaterThan(0, self::$tplId);
	}

	/** @depends testSeedFixtureChain */
	public function testListCarriesZeroSentCount(): void
	{
		$this->need();
		$tpl = self::templateRow(self::$tplId);
		$this->assertNotNull($tpl, 'template missing from list payload');
		$this->assertSame(0, $tpl['sentCount'] ?? -1);
		$this->assertSame('firma', $tpl['fields'][0]['key'] ?? '');
	}

	/** @depends testListCarriesZeroSentCount */
	public function testUpdateNameOnly(): void
	{
		$this->need();
		$r = self::http('PUT', '/apps/kanzleicheck/api/portal/form-templates/' . self::$tplId, ['name' => 'FTPL Renamed']);
		$this->assertSame(200, $r['status'], $r['raw']);
		$this->assertSame('FTPL Renamed', self::templateRow(self::$tplId)['name'] ?? '');
	}

	/** @depends testUpdateNameOnly */
	public function testUpdateFieldsWhileUnused(): void
	{
		$this->need();
		$fields = [
			['key' => 'firma', 'type' => 'short_text', 'label' => 'Firma', 'required' => true],
			['key' => 'notiz', 'type' => 'long_text', 'label' => 'Notiz'],
		];
		$r = self::http('PUT', '/apps/kanzleicheck/api/portal/form-templates/' . self::$tplId, ['name' => 'FTPL Renamed', 'fields' => $fields]);
		$this->assertSame(200, $r['status'], $r['raw']);
		$tpl = self::templateRow(self::$tplId);
		$this->assertCount(2, $tpl['fields'] ?? []);
		$this->assertSame('notiz', $tpl['fields'][1]['key'] ?? '');
	}

	/** @depends testUpdateFieldsWhileUnused */
	public function testSendLocksSchema(): void
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/forms', ['orgId' => self::$orgId, 'tplId' => self::$tplId]);
		$this->assertSame(201, $r['status'], $r['raw']);
		self::$formId = (int)($r['json']['data']['form']['id'] ?? 0);
		$this->assertGreaterThan(0, self::$formId);
		$this->assertSame(1, self::templateRow(self::$tplId)['sentCount'] ?? -1);
	}

	/** @depends testSendLocksSchema */
	public function testUpdateFieldsWhileUsedConflicts(): void
	{
		$this->need();
		$r = self::http('PUT', '/apps/kanzleicheck/api/portal/form-templates/' . self::$tplId, [
			'name' => 'FTPL Renamed',
			'fields' => [['key' => 'andere', 'type' => 'short_text', 'label' => 'Andere']],
		]);
		$this->assertSame(409, $r['status'], $r['raw']);
		$this->assertSame('TEMPLATE_IN_USE', $r['json']['error'] ?? '');
		// stored schema must be untouched
		$this->assertSame('notiz', self::templateRow(self::$tplId)['fields'][1]['key'] ?? '');
	}

	/** @depends testUpdateFieldsWhileUsedConflicts */
	public function testUpdateIdenticalFieldsWhileUsedIsNoOp(): void
	{
		$this->need();
		$tpl = self::templateRow(self::$tplId);
		$r = self::http('PUT', '/apps/kanzleicheck/api/portal/form-templates/' . self::$tplId, [
			'name' => 'FTPL Renamed v2', 'fields' => $tpl['fields'],
		]);
		$this->assertSame(200, $r['status'], $r['raw']);
		$this->assertSame('FTPL Renamed v2', self::templateRow(self::$tplId)['name'] ?? '');
	}

	/** @depends testUpdateIdenticalFieldsWhileUsedIsNoOp */
	public function testDeleteUsedTemplateConflicts(): void
	{
		$this->need();
		$r = self::http('DELETE', '/apps/kanzleicheck/api/portal/form-templates/' . self::$tplId);
		$this->assertSame(409, $r['status'], $r['raw']);
		$this->assertSame('TEMPLATE_IN_USE', $r['json']['error'] ?? '');
		$this->assertNotNull(self::templateRow(self::$tplId), 'template must survive a refused delete');
	}

	/** @depends testDeleteUsedTemplateConflicts */
	public function testUnknownIdsAreUniform404(): void
	{
		$this->need();
		$this->assertSame(404, self::http('PUT', '/apps/kanzleicheck/api/portal/form-templates/99999999', ['name' => 'x'])['status']);
		$this->assertSame(404, self::http('DELETE', '/apps/kanzleicheck/api/portal/form-templates/99999999')['status']);
	}

	/** @depends testUnknownIdsAreUniform404 */
	public function testDeleteUnusedTemplateSucceeds(): void
	{
		$this->need();
		$c = self::http('POST', '/apps/kanzleicheck/api/portal/form-templates', [
			'name' => 'FTPL Ephemeral',
			'fields' => [['key' => 'k', 'type' => 'short_text', 'label' => 'K']],
		]);
		$this->assertSame(201, $c['status'], $c['raw']);
		self::$tplId2 = (int)($c['json']['data']['template']['id'] ?? 0);
		$this->assertGreaterThan(0, self::$tplId2);
		$r = self::http('DELETE', '/apps/kanzleicheck/api/portal/form-templates/' . self::$tplId2);
		$this->assertSame(204, $r['status'], $r['raw']);
		$this->assertNull(self::templateRow(self::$tplId2), 'deleted template must leave the list');
	}
}
