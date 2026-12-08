<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Adjacent r65 proof: client-facing task labels follow the active client
 * locale too. The companion sends Accept-Language from its UI locale; the
 * API must answer English for en and German for de while status keys stay raw.
 */
final class CompanionPresetLocaleTest extends TestCase
{
	private static string $base;
	private static array $skip = [];
	private static int $orgId = 0;

	public static function setUpBeforeClass(): void
	{
		self::$base = rtrim(getenv('KZC_BASE') ?: 'http://localhost:8081', '/');
		$r = self::http('GET', '/apps/kanzleicheck/api/companion/v1/bootstrap');
		if ($r['status'] !== 200) {
			self::$skip = ['reason' => "companion API unreachable ({$r['status']})"];
		}
	}

	private static function http(string $method, string $path, ?array $body = null, array $headers = [], bool $cookies = false): array
	{
		static $cookieFile = null;
		$cookieFile ??= tempnam(sys_get_temp_dir(), 'kzc_loc_ck_');
		$ch = curl_init(self::$base . $path);
		curl_setopt_array($ch, [
			CURLOPT_RETURNTRANSFER => true,
			CURLOPT_CUSTOMREQUEST => $method,
			CURLOPT_HTTPHEADER => array_merge(['Content-Type: application/json'], $headers),
			CURLOPT_TIMEOUT => 20,
		]);
		if ($body !== null) {
			curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body));
		}
		if ($cookies) {
			curl_setopt($ch, CURLOPT_COOKIEJAR, $cookieFile);
			curl_setopt($ch, CURLOPT_COOKIEFILE, $cookieFile);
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
			return $row === false ? '' : implode("\t", array_map(fn($v) => $v === null ? 'NULL' : (string)$v, $row));
		}
		$pdo->exec($sql);
		return '';
	}

	private static function seed(): void
	{
		self::db("DELETE FROM oc_kzc_device WHERE identity_id IN (SELECT id FROM oc_kzc_identity WHERE email='loccomp@test.invalid');
DELETE FROM oc_kzc_member WHERE identity_id IN (SELECT id FROM oc_kzc_identity WHERE email='loccomp@test.invalid');
DELETE FROM oc_kzc_identity WHERE email='loccomp@test.invalid';
DELETE FROM oc_kzc_otp WHERE email='loccomp@test.invalid';
DELETE FROM oc_kzc_mail_outbox WHERE to_hash=SHA2('loccomp@test.invalid',256);
DELETE FROM oc_kzc_task WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='LOC-C-1');
DELETE FROM oc_kzc_org WHERE ref='LOC-C-1';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('Companion Locale Mandat','LOC-C-1','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_identity (email,display_name,status,created_at) VALUES ('loccomp@test.invalid','Locale Client','active',NOW());
INSERT INTO oc_kzc_member (identity_id,org_id,role,created_at,created_by) SELECT i.id,o.id,'member',NOW(),'system:test' FROM oc_kzc_identity i, oc_kzc_org o WHERE i.email='loccomp@test.invalid' AND o.ref='LOC-C-1';
INSERT INTO oc_kzc_task (org_id,title,note,status,priority,portal_visibility,revision,created_by,created_at,updated_at) SELECT id,'CompanionLocaleProbe','', 'new','normal','status',1,'system:test',NOW(),NOW() FROM oc_kzc_org WHERE ref='LOC-C-1';");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='LOC-C-1'");
	}

	private static function cleanup(): void
	{
		self::db("DELETE FROM oc_kzc_device WHERE identity_id IN (SELECT id FROM oc_kzc_identity WHERE email='loccomp@test.invalid');
DELETE FROM oc_kzc_member WHERE identity_id IN (SELECT id FROM oc_kzc_identity WHERE email='loccomp@test.invalid');
DELETE FROM oc_kzc_identity WHERE email='loccomp@test.invalid';
DELETE FROM oc_kzc_otp WHERE email='loccomp@test.invalid';
DELETE FROM oc_kzc_mail_outbox WHERE to_hash=SHA2('loccomp@test.invalid',256);
DELETE FROM oc_kzc_task WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='LOC-C-1');
DELETE FROM oc_kzc_org WHERE ref='LOC-C-1';");
		self::$orgId = 0;
	}

	public static function tearDownAfterClass(): void
	{
		if (self::$skip === []) {
			self::cleanup();
		}
	}

	private static function latestOtp(): string
	{
		return self::db("SELECT JSON_UNQUOTE(JSON_EXTRACT(params_json,'$.code')) FROM oc_kzc_mail_outbox WHERE to_hash=SHA2('loccomp@test.invalid',256) AND kind='otp' ORDER BY id DESC LIMIT 1");
	}

	private function need(): void
	{
		if (self::$skip !== []) {
			$this->markTestSkipped(self::$skip['reason']);
		}
	}

	public function testCompanionAndPortalTaskLabelsFollowRequestLocale(): void
	{
		$this->need();
		self::seed();
		$this->assertGreaterThan(0, self::$orgId);
		try {
			self::http('POST', '/apps/kanzleicheck/portal/api/auth/send', ['email' => 'loccomp@test.invalid']);
			$code = self::latestOtp();
			$this->assertMatchesRegularExpression('/^\d{6}$/', $code);

			$pair = self::http('POST', '/apps/kanzleicheck/api/companion/v1/pair', [
				'email' => 'loccomp@test.invalid', 'code' => $code, 'deviceName' => 'locale-probe', 'platform' => 'android',
			]);
			$this->assertSame(200, $pair['status'], $pair['raw']);
			$token = (string)($pair['json']['data']['deviceToken'] ?? '');
			$this->assertNotSame('', $token);

			$labels = [];
			foreach (['en', 'de'] as $lang) {
				$r = self::http('GET', '/apps/kanzleicheck/api/companion/v1/orgs/' . self::$orgId . '/tasks', null, [
					'X-KanzleiCheck-Device: ' . $token,
					'Accept-Language: ' . $lang,
				]);
				$this->assertSame(200, $r['status'], $r['raw']);
				$task = $r['json']['data']['tasks'][0] ?? null;
				$this->assertSame('new', $task['status'] ?? null);
				$labels['companion'][$lang] = $task['statusLabel'] ?? '';
			}

			// OTPs are single-use: send a second login code for the web portal session leg.
			self::http('POST', '/apps/kanzleicheck/portal/api/auth/send', ['email' => 'loccomp@test.invalid']);
			$code = self::latestOtp();
			$verify = self::http('POST', '/apps/kanzleicheck/portal/api/auth/verify', ['email' => 'loccomp@test.invalid', 'code' => $code], [], true);
			$this->assertTrue((bool)($verify['json']['success'] ?? false), $verify['raw']);
			foreach (['en', 'de'] as $lang) {
				$r = self::http('GET', '/apps/kanzleicheck/portal/api/orgs/' . self::$orgId . '/tasks', null, [
					'Accept-Language: ' . $lang,
				], true);
				$this->assertSame(200, $r['status'], $r['raw']);
				$task = $r['json']['data']['tasks'][0] ?? null;
				$this->assertSame('new', $task['statusKey'] ?? null);
				$labels['portal'][$lang] = $task['statusLabel'] ?? '';
			}

			foreach (['companion', 'portal'] as $surface) {
				$this->assertContains($labels[$surface]['en'], ['New', 'Inbox', 'Briefing', 'Reported'], $surface . ' en');
				$this->assertContains($labels[$surface]['de'], ['Neu', 'Eingang', 'Briefing', 'Gemeldet'], $surface . ' de');
				$this->assertNotSame($labels[$surface]['en'], $labels[$surface]['de'], $surface . ' locale had no effect');
			}
		} finally {
			self::cleanup();
		}
	}
}
