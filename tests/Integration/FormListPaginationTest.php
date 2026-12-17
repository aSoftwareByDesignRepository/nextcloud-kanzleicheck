<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Sent-questionnaires pagination on the live instance: the cross-org list
 * is one direct query (not per-org merges), pages are bounded by
 * limit+offset and report hasMore, ids never repeat across pages, ordering
 * is newest-first, garbage params fall back to safe bounds, and the
 * org-scoped branch paginates independently.
 * Requires the dev stack + NC_ADMIN_* creds in tests/e2e/.env.
 */
final class FormListPaginationTest extends TestCase
{
	private static string $base;
	private static string $auth;
	private static array $skip = [];
	private static int $orgId = 0;
	private static int $orgId2 = 0;
	private static int $tplId = 0;
	private const SEED = 55;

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
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?limit=1');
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
		if (self::$orgId > 0) {
			self::db("DELETE FROM oc_kzc_form WHERE org_id IN (" . self::$orgId . ',' . self::$orgId2 . ");");
			self::db("DELETE FROM oc_kzc_org WHERE id IN (" . self::$orgId . ',' . self::$orgId2 . ");");
		}
		if (self::$tplId > 0) {
			self::db("DELETE FROM oc_kzc_form_tpl WHERE id=" . self::$tplId . ";");
		}
	}

	private static function ids(array $json): array
	{
		return array_map(fn($f) => (int)$f['id'], $json['data']['forms'] ?? []);
	}

	public function testSeedFixtureData(): void
	{
		$this->need();
		self::db("DELETE FROM oc_kzc_form WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref IN ('FPAGE-1','FPAGE-2'));
DELETE FROM oc_kzc_org WHERE ref IN ('FPAGE-1','FPAGE-2');
DELETE FROM oc_kzc_form_tpl WHERE name='FPAGE Fixture Tpl';
INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('FormPage Fixture','FPAGE-1','company','active',1,'system:test',NOW(),NOW()),('Aardvark Fixture','FPAGE-2','company','active',1,'system:test',NOW(),NOW());
INSERT INTO oc_kzc_form_tpl (name,fields_json,created_by,created_at) VALUES ('FPAGE Fixture Tpl','[{\"key\":\"k\",\"type\":\"short_text\",\"label\":\"L\",\"required\":false}]','system:test',NOW());");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='FPAGE-1'");
		self::$orgId2 = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='FPAGE-2'");
		self::$tplId = (int)self::db("SELECT id FROM oc_kzc_form_tpl WHERE name='FPAGE Fixture Tpl'");
		$this->assertGreaterThan(0, self::$orgId);
		$this->assertGreaterThan(0, self::$orgId2);
		$this->assertGreaterThan(0, self::$tplId);
		$vals = implode(',', array_fill(0, self::SEED,
			'(' . self::$orgId . ',' . self::$tplId . ",NULL,'submitted','portal:fpage',NOW(),NOW())"));
		// FPAGE-2: staggered submitted_at + one open (NULL) row — sort probes
		$vals .= ',(' . self::$orgId2 . ',' . self::$tplId . ",NULL,'submitted','portal:fpage','2020-01-01 00:00:00',NOW())"
			. ',(' . self::$orgId2 . ',' . self::$tplId . ",NULL,'submitted','portal:fpage','2020-06-01 00:00:00',NOW())"
			. ',(' . self::$orgId2 . ',' . self::$tplId . ",NULL,'open',NULL,NULL,NOW())";
		self::db("INSERT INTO oc_kzc_form (org_id,tpl_id,req_item_id,state,submitted_by,submitted_at,created_at) VALUES {$vals};");
		$this->assertSame((string)self::SEED,
			self::db("SELECT COUNT(*) FROM oc_kzc_form WHERE org_id=" . self::$orgId));
	}

	/** @depends testSeedFixtureData */
	public function testFirstPageBoundedAndReportsHasMore(): void
	{
		$this->need();
		$total = (int)self::db("SELECT COUNT(*) FROM oc_kzc_form");
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?limit=50');
		$this->assertSame(200, $r['status'], $r['raw']);
		$this->assertCount(50, $r['json']['data']['forms']);
		$this->assertTrue($r['json']['data']['hasMore'] ?? false);
		$this->assertSame($total, $r['json']['data']['total'] ?? -1, 'total must match the table count');
		$this->assertSame(50, $r['json']['data']['perPage'] ?? -1);
	}

	/** @depends testSeedFixtureData */
	public function testPerPageWhitelistFloorsToDefault(): void
	{
		$this->need();
		// §3.11 sizes are {10,25,50,100} — anything else applies the default 25
		foreach (['limit=7', 'limit=200', 'limit=999999', 'limit=abc', 'limit=0', 'limit=-5'] as $bad) {
			$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?' . $bad);
			$this->assertSame(200, $r['status'], $bad . ' → ' . $r['raw']);
			$this->assertSame(25, $r['json']['data']['perPage'] ?? -1, $bad . ' must floor to the 25 default');
			$this->assertLessThanOrEqual(25, count($r['json']['data']['forms']), $bad);
		}
		foreach ([10, 25, 50, 100] as $ok) {
			$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?limit=' . $ok);
			$this->assertSame(200, $r['status']);
			$this->assertSame($ok, $r['json']['data']['perPage'] ?? -1);
			$this->assertLessThanOrEqual($ok, count($r['json']['data']['forms']));
		}
	}

	/** @depends testSeedFixtureData */
	public function testPagesAreDisjointAndOrderedNewestFirst(): void
	{
		$this->need();
		$total = (int)self::db("SELECT COUNT(*) FROM oc_kzc_form");
		$pages = [];
		for ($off = 0; $off < $total + 50; $off += 50) {
			$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?limit=50&offset=' . $off);
			$this->assertSame(200, $r['status'], $r['raw']);
			$ids = self::ids($r['json']);
			$pages[] = $ids;
			$hasMore = $r['json']['data']['hasMore'] ?? null;
			if ($hasMore === false) {
				break;
			}
			$this->assertNotSame([], $ids, "page at offset {$off} must not be empty while hasMore");
		}
		$flat = array_merge(...$pages);
		$this->assertCount($total, $flat, 'all rows across pages');
		$this->assertSame($total, count(array_unique($flat)), 'no id may repeat across pages');
		$sorted = $flat;
		rsort($sorted);
		$this->assertSame($sorted, $flat, 'newest-first ordering must hold across page boundaries');
		// the terminating page reported hasMore=false exactly once at the end
		$this->assertFalse($r['json']['data']['hasMore'] ?? true);
	}

	/** @depends testSeedFixtureData */
	public function testOrgScopedBranchPaginatesIndependently(): void
	{
		$this->need();
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?orgId=' . self::$orgId . '&limit=50');
		$this->assertSame(200, $r['status'], $r['raw']);
		$this->assertCount(50, $r['json']['data']['forms']);
		$this->assertTrue($r['json']['data']['hasMore'] ?? false);
		$this->assertSame(self::SEED, $r['json']['data']['total'] ?? -1, 'org-scoped total counts only this org');
		foreach ($r['json']['data']['forms'] as $f) {
			$this->assertSame(self::$orgId, (int)$f['orgId']);
		}
		$r2 = self::http('GET', '/apps/kanzleicheck/api/portal/forms?orgId=' . self::$orgId . '&limit=50&offset=50');
		$this->assertSame(200, $r2['status']);
		$this->assertCount(self::SEED - 50, $r2['json']['data']['forms']);
		$this->assertFalse($r2['json']['data']['hasMore'] ?? true);
	}

	/** @depends testSeedFixtureData */
	public function testGarbageAndOutOfBoundsParamsFallBackSafely(): void
	{
		$this->need();
		foreach (['limit=abc', 'limit=0', 'limit=-5'] as $bad) {
			$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?' . $bad);
			$this->assertSame(200, $r['status'], $bad . ' → ' . $r['raw']);
			$this->assertNotEmpty($r['json']['data']['forms'], $bad . ' must fall back to the default page');
		}
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?offset=-9');
		$this->assertSame(200, $r['status']);
		$this->assertNotEmpty($r['json']['data']['forms']);
		// offset far past the end → empty page, no error
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?offset=99999999');
		$this->assertSame(200, $r['status']);
		$this->assertSame([], $r['json']['data']['forms']);
		$this->assertFalse($r['json']['data']['hasMore'] ?? true);
	}

	/** @depends testSeedFixtureData */
	public function testStateFilterStillAppliesWithinPages(): void
	{
		$this->need();
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?state=open&limit=100');
		$this->assertSame(200, $r['status']);
		foreach ($r['json']['data']['forms'] as $f) {
			$this->assertSame('open', $f['state']);
		}
	}

	// ── ?sort=&dir= contract (Sent table sortable headers, §3.20) ──

	/** @depends testSeedFixtureData */
	public function testSortClientAscOrdersByOrgNameNotId(): void
	{
		$this->need();
		// 'Aardvark Fixture' (FPAGE-2, the HIGHER org id) must precede
		// 'FormPage Fixture' (FPAGE-1) — proving the join orders by NAME.
		// A relative assertion stays deterministic no matter which stray
		// orgs exist in the shared dev DB. The table exceeds one page, so
		// collect the positions of both seeded orgs across all pages.
		foreach (['asc', 'desc'] as $dir) {
			[$pos1, $pos2] = [[], []];
			for ($off = 0; $off < 2000; $off += 100) {
				$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?sort=client&dir=' . $dir . '&limit=100&offset=' . $off);
				$this->assertSame(200, $r['status'], $r['raw']);
				foreach ($r['json']['data']['forms'] as $i => $f) {
					if ((int)$f['orgId'] === self::$orgId) { $pos1[] = $off + $i; }
					if ((int)$f['orgId'] === self::$orgId2) { $pos2[] = $off + $i; }
				}
				if (!($r['json']['data']['hasMore'] ?? false)) { break; }
			}
			$this->assertNotEmpty($pos1, 'FPAGE-1 rows must be reachable');
			$this->assertNotEmpty($pos2, 'FPAGE-2 rows must be reachable');
			[$first, $second] = $dir === 'asc' ? [$pos2, $pos1] : [$pos1, $pos2];
			$this->assertLessThan(min($second), max($first),
				"dir={$dir}: every 'Aardvark Fixture' row must precede every 'FormPage Fixture' row");
		}
	}

	/** @depends testSeedFixtureData */
	public function testSortSubmittedLeavesUndatedTrailing(): void
	{
		$this->need();
		// FPAGE-2 has exactly 3 forms: two dated submissions + one open (NULL).
		// open forms have no submitted_at — NULLs must trail, not lead.
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?orgId=' . self::$orgId2 . '&sort=submitted&dir=asc&limit=100');
		$this->assertSame(200, $r['status'], $r['raw']);
		$forms = $r['json']['data']['forms'];
		$this->assertCount(3, $forms);
		$this->assertSame('2020-01-01', substr((string)$forms[0]['submittedAt'], 0, 10));
		$this->assertSame('2020-06-01', substr((string)$forms[1]['submittedAt'], 0, 10));
		$this->assertNull($forms[2]['submittedAt'], 'the undated open form must trail');
	}

	/** @depends testSeedFixtureData */
	public function testSortSentAscOrdersByIdAscending(): void
	{
		$this->need();
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?sort=sent&dir=asc&limit=100');
		$this->assertSame(200, $r['status'], $r['raw']);
		$ids = self::ids($r['json']);
		$sorted = $ids;
		sort($sorted);
		$this->assertSame($sorted, $ids, 'sort=sent&dir=asc must order strictly by id asc');
	}

	/** @depends testSeedFixtureData */
	public function testUnknownSortKeyIsFieldError(): void
	{
		$this->need();
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/forms?sort=bogus');
		$this->assertNotSame(200, $r['status'], 'unknown sort keys must not be silently ignored');
		$this->assertSame('VALIDATION_FAILED', $r['json']['error'] ?? '');
	}
}
