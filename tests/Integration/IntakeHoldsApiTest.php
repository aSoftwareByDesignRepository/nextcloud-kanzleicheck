<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use PHPUnit\Framework\TestCase;

/**
 * Intake-holds staff API on the live instance: the review payload carries
 * sender/subject/body/files evidence, decide is uniform-404 for unknown or
 * already-settled holds, invalid actions are validation failures, and a
 * decide settles the row so it leaves the held list exactly once.
 * Requires the dev stack + NC_ADMIN_* creds in tests/e2e/.env.
 */
final class IntakeHoldsApiTest extends TestCase
{
	private static string $base;
	private static string $auth;
	private static array $skip = [];
	private static int $orgId = 0;
	private static array $holdIds = [];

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
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/intake-holds');
		if ($r['status'] !== 200) {
			self::$skip = ['reason' => "staff API unreachable ({$r['status']})"];
		}
	}

	private static function http(string $method, string $path, ?array $body = null, bool $withAuth = true): array
	{
		$headers = ['Content-Type: application/json'];
		if ($withAuth) {
			$headers[] = 'Authorization: ' . self::$auth;
		}
		$ch = curl_init(self::$base . $path);
		curl_setopt_array($ch, [
			CURLOPT_RETURNTRANSFER => true,
			CURLOPT_CUSTOMREQUEST => $method,
			CURLOPT_HTTPHEADER => $headers,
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

	private static function seedHold(string $subject, ?string $body = 'Fixture body'): int
	{
		$msgHash = hash('sha256', 'itest-' . $subject . '-' . microtime(true));
		$bodySql = $body === null ? 'NULL' : "'" . addslashes($body) . "'";
		self::db("INSERT INTO oc_kzc_intake_hold (org_id,msg_hash,sender_hash,sender,subject,body,received_at,state) VALUES ("
			. self::$orgId . ",'{$msgHash}','" . hash('sha256', 'sender-' . $subject) . "','fixture@example.test','"
			. addslashes($subject) . "',{$bodySql},NOW(),'held');");
		$id = (int)self::db("SELECT id FROM oc_kzc_intake_hold WHERE msg_hash='{$msgHash}'");
		self::$holdIds[] = $id;
		return $id;
	}

	public static function tearDownAfterClass(): void
	{
		foreach (self::$holdIds as $id) {
			self::db("DELETE FROM oc_kzc_intake_hold WHERE id={$id};");
		}
		if (self::$orgId > 0) {
			self::db("DELETE FROM oc_kzc_message WHERE conv_id IN (SELECT id FROM oc_kzc_conv WHERE org_id=" . self::$orgId . ");");
			self::db("DELETE FROM oc_kzc_conv WHERE org_id=" . self::$orgId . ";");
			self::db("DELETE FROM oc_kzc_org WHERE id=" . self::$orgId . ";");
		}
	}

	public function testSeedFixtureOrg(): int
	{
		$this->need();
		self::db("DELETE FROM oc_kzc_intake_hold WHERE org_id IN (SELECT id FROM oc_kzc_org WHERE ref='HOLD-1');DELETE FROM oc_kzc_org WHERE ref='HOLD-1';");
		self::db("INSERT INTO oc_kzc_org (name,ref,kind,state,app_on,created_by,created_at,updated_at) VALUES ('Hold Fixture','HOLD-1','company','active',0,'system:test',NOW(),NOW());");
		self::$orgId = (int)self::db("SELECT id FROM oc_kzc_org WHERE ref='HOLD-1'");
		$this->assertGreaterThan(0, self::$orgId);
		return self::$orgId;
	}

	/** @depends testSeedFixtureOrg */
	public function testHoldPayloadCarriesReviewEvidence(): void
	{
		$this->need();
		$id = self::seedHold('Fixture subject — review me', 'Dear team, please file this.');
		$r = self::http('GET', '/apps/kanzleicheck/api/portal/intake-holds?orgId=' . self::$orgId);
		$this->assertSame(200, $r['status']);
		$holds = $r['json']['data']['holds'] ?? [];
		$row = null;
		foreach ($holds as $h) {
			if ((int)$h['id'] === $id) {
				$row = $h;
			}
		}
		$this->assertNotNull($row, 'seeded hold must appear in the held list');
		foreach (['id', 'orgId', 'orgName', 'sender', 'subject', 'body', 'receivedAt', 'state', 'files'] as $key) {
			$this->assertArrayHasKey($key, $row, "payload missing {$key}");
		}
		$this->assertSame('Hold Fixture', $row['orgName']);
		$this->assertSame('fixture@example.test', $row['sender']);
		$this->assertSame('Fixture subject — review me', $row['subject']);
		$this->assertSame('Dear team, please file this.', $row['body']);
		$this->assertSame('held', $row['state']);
		$this->assertSame([], $row['files']);
	}

	/** @depends testSeedFixtureOrg */
	public function testDecideUnknownHoldIsUniform404(): void
	{
		$this->need();
		$r = self::http('POST', '/apps/kanzleicheck/api/portal/intake-holds/99999999/decide', ['action' => 'accept']);
		$this->assertSame(404, $r['status']);
	}

	/** @depends testSeedFixtureOrg */
	public function testDecideInvalidActionIsValidationFailure(): void
	{
		$this->need();
		$id = self::seedHold('Invalid-action fixture');
		$r = self::http('POST', "/apps/kanzleicheck/api/portal/intake-holds/{$id}/decide", ['action' => 'bogus']);
		$this->assertSame(400, $r['status']);
		$this->assertSame('VALIDATION_FAILED', $r['json']['error'] ?? null);
		// undecided: the row must still be listed as held
		$r2 = self::http('GET', '/apps/kanzleicheck/api/portal/intake-holds?orgId=' . self::$orgId);
		$still = false;
		foreach (($r2['json']['data']['holds'] ?? []) as $h) {
			if ((int)$h['id'] === $id) {
				$still = true;
			}
		}
		$this->assertTrue($still, 'invalid action must not settle the hold');
	}

	/** @depends testSeedFixtureOrg */
	public function testDiscardSettlesExactlyOnce(): void
	{
		$this->need();
		$id = self::seedHold('Discard fixture');
		$r = self::http('POST', "/apps/kanzleicheck/api/portal/intake-holds/{$id}/decide", ['action' => 'discard']);
		$this->assertSame(200, $r['status']);
		$this->assertSame('discarded', $r['json']['data']['state'] ?? null);
		// second decide → uniform 404 (settled holds are not visible)
		$r2 = self::http('POST', "/apps/kanzleicheck/api/portal/intake-holds/{$id}/decide", ['action' => 'discard']);
		$this->assertSame(404, $r2['status']);
		$this->assertSame('discarded', self::db("SELECT state FROM oc_kzc_intake_hold WHERE id={$id}"));
	}

	/** @depends testSeedFixtureOrg */
	public function testAcceptSettlesAndLeavesHeldList(): void
	{
		$this->need();
		$id = self::seedHold('Accept fixture', 'Please file the attached contract.');
		$r = self::http('POST', "/apps/kanzleicheck/api/portal/intake-holds/{$id}/decide", ['action' => 'accept']);
		$this->assertSame(200, $r['status']);
		$data = $r['json']['data'] ?? [];
		$this->assertSame('accepted', $data['state'] ?? null);
		$this->assertArrayHasKey('bodyPosted', $data);
		// no quarantined attachments seeded → nothing filed, still a valid accept
		$this->assertSame(0, $data['stored'] ?? -1);
		$r2 = self::http('GET', '/apps/kanzleicheck/api/portal/intake-holds?orgId=' . self::$orgId);
		foreach (($r2['json']['data']['holds'] ?? []) as $h) {
			$this->assertNotSame($id, (int)$h['id'], 'accepted hold must leave the held list');
		}
		$this->assertSame('accepted', self::db("SELECT state FROM oc_kzc_intake_hold WHERE id={$id}"));
		$this->assertNotSame('', self::db("SELECT reviewed_by FROM oc_kzc_intake_hold WHERE id={$id}"), 'reviewer must be recorded');
	}

	public function testAcceptWithoutOrgKeepsHeldAndQuarantine(): void
	{
		$this->need();
		// org deleted between hold and decide: the quarantined file must
		// survive — a failed accept can never silently drop attachments.
		$id = self::seedHold('No-org fixture');
		self::db("UPDATE oc_kzc_intake_hold SET org_id=99999999 WHERE id={$id}");
		self::seedBufferedFile($id, 'stuck.pdf', 'payload');
		try {
			$r = self::http('POST', "/apps/kanzleicheck/api/portal/intake-holds/{$id}/decide", ['action' => 'accept']);
			$this->assertSame(200, $r['status']);
			$data = $r['json']['data'] ?? [];
			$this->assertSame('held', $data['state'] ?? null);
			$this->assertSame(1, $data['failed'] ?? -1);
			$this->assertSame(['stuck.pdf'], $data['errors'] ?? null);
			$this->assertSame('held', self::db("SELECT state FROM oc_kzc_intake_hold WHERE id={$id}"), 'unfilable accept must not settle the hold');
			$this->assertSame('', self::db("SELECT COALESCE(reviewed_by,'') FROM oc_kzc_intake_hold WHERE id={$id}"), 'unfilable accept must not record a reviewer');
			$this->assertSame(
				[['name' => 'stuck.pdf', 'size' => 7]],
				self::holdService()->bufferedFiles($id),
				'quarantined file must survive a failed accept',
			);
		} finally {
			self::holdService()->clearBuffer($id);
		}
	}

	private static function holdService(): \OCA\KanzleiCheck\Service\IntakeHoldService
	{
		return \OCP\Server::get(\OCA\KanzleiCheck\Service\IntakeHoldService::class);
	}

	private static function seedBufferedFile(int $holdId, string $name, string $content): void
	{
		$tmp = tempnam(sys_get_temp_dir(), 'kzc_hold_test_');
		if ($tmp === false) {
			throw new \RuntimeException('tempnam failed');
		}
		file_put_contents($tmp, $content);
		try {
			self::holdService()->bufferFile($holdId, $name, $tmp);
		} finally {
			@unlink($tmp);
		}
	}
}
