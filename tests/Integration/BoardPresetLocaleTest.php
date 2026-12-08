<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Staff board preset labels are chrome and must follow the staff member's
 * core language while status enum keys remain stable. Live-instance proof
 * for the r65 cross-language leak: the same seeded task/board is read under
 * core/lang=en and core/lang=de, then the shared fixture locale is restored.
 */
final class BoardPresetLocaleTest extends TestCase
{
	private static string $base;
	private static string $auth;
	private static string $user = '';
	private static string $originalLang = '';
	private static array $skip = [];
	private static int $orgId = 0;
	private static int $taskId = 0;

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
		self::$user = (string)$u;
		self::$base = rtrim(getenv('KZC_BASE') ?: ($b ?? 'http://localhost:8081'), '/');
		self::$auth = 'Basic ' . base64_encode("$u:$p");
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/board');
		if ($r['status'] !== 200) {
			self::$skip = ['reason' => "staff API unreachable ({$r['status']})"];
			return;
		}
		$q = str_replace("'", "''", self::$user);
		self::$originalLang = self::db("SELECT configvalue FROM oc_preferences WHERE userid='$q' AND appid='core' AND configkey='lang' LIMIT 1");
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

	private static function setLang(string $lang): void
	{
		$q = str_replace("'", "''", self::$user);
		$l = str_replace("'", "''", $lang);
		self::db("DELETE FROM oc_preferences WHERE userid='$q' AND appid='core' AND configkey='lang';
INSERT INTO oc_preferences (userid,appid,configkey,configvalue) VALUES ('$q','core','lang','$l');");
	}

	private static function restoreLang(): void
	{
		if (self::$user === '') {
			return;
		}
		$q = str_replace("'", "''", self::$user);
		self::db("DELETE FROM oc_preferences WHERE userid='$q' AND appid='core' AND configkey='lang';");
		if (self::$originalLang !== '') {
			$l = str_replace("'", "''", self::$originalLang);
			self::db("INSERT INTO oc_preferences (userid,appid,configkey,configvalue) VALUES ('$q','core','lang','$l');");
		}
	}

	private static function seedTask(): void
	{
		self::db("DELETE FROM oc_kzc_task WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='LOC-1');
DELETE FROM oc_kzc_org WHERE ref='LOC-1';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('Locale Mandat','LOC-1','company','active',0,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_task (org_id,title,note,status,priority,portal_visibility,revision,created_by,created_at,updated_at) SELECT id,'LocaleProbe','', 'new','normal','status',1,'system:test',NOW(),NOW() FROM oc_kzc_org WHERE ref='LOC-1';");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='LOC-1'");
		self::$taskId = (int)self::db("SELECT id FROM oc_kzc_task WHERE org_id=" . self::$orgId);
	}

	private static function cleanupFixture(): void
	{
		if (self::$orgId > 0) {
			self::db("DELETE FROM oc_kzc_task WHERE org_id=" . self::$orgId . ";
DELETE FROM oc_kzc_org WHERE id=" . self::$orgId . ";");
		}
		self::$orgId = 0;
		self::$taskId = 0;
	}

	public static function tearDownAfterClass(): void
	{
		self::cleanupFixture();
		self::restoreLang();
	}

	private function need(): void
	{
		if (self::$skip !== []) {
			$this->markTestSkipped(self::$skip['reason']);
		}
	}

	/** @return array<string,array{label:string,cards:list<array<string,mixed>>}> */
	private static function boardColumns(): array
	{
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/board');
		self::assertSame(200, $r['status'], $r['raw']);
		return $r['json']['data']['columns'] ?? [];
	}

	public function testBoardPresetLabelsFollowStaffCoreLanguageAndKeepEnumKeys(): void
	{
		$this->need();
		self::seedTask();
		$this->assertGreaterThan(0, self::$taskId);
		try {
			self::setLang('en');
			$en = self::boardColumns();
			$this->assertEqualsCanonicalizing(['new', 'in_progress', 'waiting', 'done'], array_keys($en));
			$this->assertContains($en['new']['label'], ['New', 'Inbox', 'Briefing', 'Reported']);
			$this->assertSame('In progress', $en['in_progress']['label']);
			$this->assertContains($en['waiting']['label'], ['Waiting', 'Awaiting client', 'Review', 'Waiting for reply', 'Waiting for client']);
			$this->assertContains($en['done']['label'], ['Done', 'Solved']);

			$d = self::http('GET', '/apps/kanzleicheck/api/portal/tasks/' . self::$taskId);
			$this->assertSame(200, $d['status'], $d['raw']);
			$this->assertSame('new', $d['json']['data']['task']['status']);
			$this->assertSame($en['new']['label'], $d['json']['data']['task']['statusLabel']);

			self::setLang('de');
			$de = self::boardColumns();
			$this->assertEqualsCanonicalizing(['new', 'in_progress', 'waiting', 'done'], array_keys($de));
			$this->assertContains($de['new']['label'], ['Neu', 'Eingang', 'Briefing', 'Gemeldet']);
			$this->assertContains($de['in_progress']['label'], ['In Bearbeitung', 'In Arbeit']);
			$this->assertContains($de['waiting']['label'], ['Wartet', 'In Abstimmung', 'Abnahme', 'Wartet auf Rückmeldung', 'Wartet auf Kunde']);
			$this->assertContains($de['done']['label'], ['Erledigt', 'Fertig', 'Gelöst']);

			$d = self::http('GET', '/apps/kanzleicheck/api/portal/tasks/' . self::$taskId);
			$this->assertSame(200, $d['status'], $d['raw']);
			$this->assertSame('new', $d['json']['data']['task']['status']);
			$this->assertSame($de['new']['label'], $d['json']['data']['task']['statusLabel']);
		} finally {
			self::restoreLang();
			self::cleanupFixture();
		}
	}
}
