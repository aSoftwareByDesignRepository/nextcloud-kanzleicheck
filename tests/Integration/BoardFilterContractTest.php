<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Board filter contract (GET /api/portal/board?filter[k]=v): every key the
 * staff filter panel can send must actually narrow the result — including
 * the `assignee=mine` UI alias, which previously reached the mapper as the
 * literal string 'mine' and always produced an empty board. Unknown keys
 * stay a field error, never a silent ignore. Live-instance test: needs the
 * dev stack + NC_ADMIN_* creds in tests/e2e/.env.
 */
final class BoardFilterContractTest extends TestCase
{
	private const REF = 'BFLT-1';

	private static string $base;
	private static string $auth;
	private static string $user = '';
	private static array $skip = [];
	private static int $orgId = 0;
	private static int $otherOrgId = 0;
	private static int $mineId = 0;    // assignee = staff uid, urgent, overdue, series
	private static int $plainId = 0;   // no assignee, normal, no due date

	public static function setUpBeforeClass(): void
	{
		$envFile = __DIR__ . '/../e2e/.env';
		$u = $p = $b = null;
		if (is_file($envFile)) {
			foreach (file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
				if (str_starts_with($line, 'NC_ADMIN_USER=')) { $u = substr($line, 14); }
				if (str_starts_with($line, 'NC_ADMIN_PASS=')) { $p = substr($line, 14); }
				if (str_starts_with($line, 'NC_BASE_URL=')) { $b = substr($line, 12); }
				// db() falls back to getenv(); the .env file is the local SoT
				// for the dev-stack credentials, so honour it here too.
				foreach (['KZC_DB_DSN', 'KZC_DB_HOST', 'KZC_DB_NAME', 'KZC_DB_USER', 'KZC_DB_PASSWORD'] as $k) {
					if (str_starts_with($line, $k . '=') && getenv($k) === false) {
						putenv($k . '=' . substr($line, strlen($k) + 1));
					}
				}
			}
		}
		if (empty($u) || empty($p)) {
			self::$skip = ['reason' => 'no NC_ADMIN_* creds in tests/e2e/.env'];
			return;
		}
		self::$user = (string)$u;
		self::$base = rtrim(getenv('KZC_BASE') ?: ($b ?? 'http://localhost:8081'), '/');
		self::$auth = 'Basic ' . base64_encode("$u:$p");

		$ref = self::REF;
		$uid = str_replace("'", "''", self::$user);
		self::db("DELETE FROM oc_kzc_task WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref IN ('{$ref}','{$ref}-B'));
DELETE FROM oc_kzc_org WHERE ref IN ('{$ref}','{$ref}-B');
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('Filter Mandat','{$ref}','company','active',0,'system:test',NOW(),NOW()),('Filter Other','{$ref}-B','company','active',0,'system:test',NOW(),NOW());");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='{$ref}'");
		self::$otherOrgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='{$ref}-B'");
		if (self::$orgId <= 0) {
			self::$skip = ['reason' => 'seed org missing'];
			return;
		}
		self::db("INSERT INTO oc_kzc_task (org_id,title,status,priority,portal_visibility,revision,created_by,assignee,due_date,series_id,created_at,updated_at) VALUES
 (" . self::$orgId . ",'BfltMine','new','urgent','status',1,'system:test','{$uid}','2020-01-01',42,NOW(),NOW()),
 (" . self::$orgId . ",'BfltPlain','new','normal','status',1,'system:test',NULL,NULL,NULL,NOW(),NOW()),
 (" . self::$otherOrgId . ",'BfltOther','new','normal','status',1,'system:test',NULL,NULL,NULL,NOW(),NOW());");
		self::$mineId = (int)self::db("SELECT id FROM oc_kzc_task WHERE title='BfltMine'");
		self::$plainId = (int)self::db("SELECT id FROM oc_kzc_task WHERE title='BfltPlain'");
		if (self::$mineId <= 0 || self::$plainId <= 0) {
			self::$skip = ['reason' => 'seed tasks missing'];
		}
	}

	public static function tearDownAfterClass(): void
	{
		if (self::$orgId > 0) {
			self::db("DELETE FROM oc_kzc_audit WHERE target_type='task' AND target_id IN (" . self::$mineId . ',' . self::$plainId . ");");
			self::db('DELETE FROM oc_kzc_task WHERE org_id IN (' . self::$orgId . ',' . self::$otherOrgId . ');');
			self::db('DELETE FROM oc_kzc_org WHERE id IN (' . self::$orgId . ',' . self::$otherOrgId . ');');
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
			return $row === false ? '' : implode("\t", array_map(fn($v) => $v === null ? 'NULL' : (string)$v, $row));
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

	/** All card ids a filtered board response carries, across columns. */
	private static function cardIds(array $response): array
	{
		$ids = [];
		foreach (($response['json']['data']['columns'] ?? []) as $col) {
			foreach (($col['cards'] ?? []) as $card) {
				$ids[] = (int)$card['id'];
			}
		}
		return $ids;
	}

	private static function board(string $query): array
	{
		return self::http('GET', '/apps/kanzleicheck/api/portal/board' . ($query !== '' ? '?' . $query : ''));
	}

	public function testAssigneeMineResolvesToStaffUid(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bassignee%5D=mine'));
		$this->assertContains(self::$mineId, $ids, 'assignee=mine must match tasks assigned to the caller');
		$this->assertNotContains(self::$plainId, $ids);
	}

	public function testAssigneeLiteralUidStillWorks(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bassignee%5D=' . urlencode(self::$user)));
		$this->assertContains(self::$mineId, $ids);
		$this->assertNotContains(self::$plainId, $ids);
	}

	public function testUnknownAssigneeMatchesNothing(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bassignee%5D=nobody-real'));
		$this->assertNotContains(self::$mineId, $ids);
		$this->assertNotContains(self::$plainId, $ids);
	}

	public function testPriorityFilterNarrows(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bpriority%5D=urgent'));
		$this->assertContains(self::$mineId, $ids);
		$this->assertNotContains(self::$plainId, $ids);
	}

	public function testOrgIdFilterNarrows(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5BorgId%5D=' . self::$orgId));
		$this->assertContains(self::$mineId, $ids);
		$this->assertContains(self::$plainId, $ids);
		$other = self::cardIds(self::board('filter%5BorgId%5D=' . self::$otherOrgId));
		$this->assertNotContains(self::$mineId, $other);
		$this->assertNotContains(self::$plainId, $other);
	}

	public function testDueOverdueFilter(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bdue%5D=overdue'));
		$this->assertContains(self::$mineId, $ids);
		$this->assertNotContains(self::$plainId, $ids);
	}

	public function testDueNoneFilter(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bdue%5D=none'));
		$this->assertContains(self::$plainId, $ids);
		$this->assertNotContains(self::$mineId, $ids);
	}

	public function testSeriesFilter(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5Bseries%5D=1'));
		$this->assertContains(self::$mineId, $ids);
		$this->assertNotContains(self::$plainId, $ids);
	}

	public function testUnknownFilterKeyIsFieldError(): void
	{
		$this->need();
		$r = self::board('filter%5Bbogus%5D=x');
		$this->assertNotSame(200, $r['status'], 'unknown filter keys must not be silently ignored');
		$this->assertSame('VALIDATION_FAILED', $r['json']['error'] ?? '');
	}

	public function testSortTitleAscOrdersCards(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5BorgId%5D=' . self::$orgId . '&sort=title&dir=asc'));
		// 'BfltMine' < 'BfltPlain' alphabetically — asc puts Mine first
		$this->assertLessThan(array_search(self::$plainId, $ids, true), array_search(self::$mineId, $ids, true));
	}

	public function testSortDueAscLeavesUndatedLast(): void
	{
		$this->need();
		$ids = self::cardIds(self::board('filter%5BorgId%5D=' . self::$orgId . '&sort=due&dir=asc'));
		// dated before undated — NULLs must never lead "soonest first"
		$this->assertLessThan(array_search(self::$plainId, $ids, true), array_search(self::$mineId, $ids, true));
	}

	public function testSortPriorityRanksUrgentFirst(): void
	{
		$this->need();
		// alphabetical order of the word column (high,low,normal,urgent) would
		// put 'normal' before 'urgent' — the CASE rank must win: ASC = most
		// urgent first.
		$ids = self::cardIds(self::board('filter%5BorgId%5D=' . self::$orgId . '&sort=priority&dir=asc'));
		$this->assertLessThan(array_search(self::$plainId, $ids, true), array_search(self::$mineId, $ids, true));
	}

	public function testUnknownSortKeyIsFieldError(): void
	{
		$this->need();
		$r = self::board('sort=bogus');
		$this->assertNotSame(200, $r['status'], 'unknown sort keys must not be silently ignored');
		$this->assertSame('VALIDATION_FAILED', $r['json']['error'] ?? '');
	}
}
