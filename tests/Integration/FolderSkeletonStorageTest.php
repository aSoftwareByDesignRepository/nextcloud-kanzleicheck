<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\TestCase;

class FolderSkeletonStorageTest extends TestCase
{
	public function testClientWebDavDownloadAndWritableSubsharePermissions(): void
	{
		$users = Server::get(IUserManager::class);
		$suffix = bin2hex(random_bytes(6));
		$ownerUid = 'kzc_owner_' . $suffix;
		$clientUid = 'kzc_client_' . $suffix;
		$password = bin2hex(random_bytes(24));
		$owner = $users->createUser($ownerUid, bin2hex(random_bytes(24)));
		$this->assertNotFalse($owner);
		$client = null;
		try {
			$client = $users->createUser($clientUid, $password);
			$this->assertNotFalse($client);
			$root = Server::get(IRootFolder::class);
			$folder = $root->getUserFolder($ownerUid)->newFolder('Client-' . $suffix);
			$readonly = $folder->newFolder('Read-only');
			$readonly->newFile('download.txt', 'Readable client content');
			$writable = $folder->newFolder('Writable');
			$manager = Server::get(\OCP\Share\IManager::class);
			$share = $manager->newShare();
			$share->setNode($folder);
			$share->setShareType(\OCP\Share\IShare::TYPE_USER);
			$share->setSharedWith($clientUid);
			$share->setSharedBy($ownerUid);
			$share->setPermissions(\OCP\Constants::PERMISSION_READ);
			$share = $manager->createShare($share);
			$base = '/remote.php/dav/files/' . rawurlencode($clientUid) . $share->getTarget();
			$get = $this->dav('GET', $base . '/Read-only/download.txt', $clientUid, $password);
			$this->assertSame(200, $get['status'], $get['body']);
			$this->assertSame('Readable client content', $get['body']);
			$this->assertSame(403, $this->dav('PUT', $base . '/Read-only/denied.txt', $clientUid, $password, 'denied')['status']);
			$this->assertSame(403, $this->dav('PUT', $base . '/Writable/denied.txt', $clientUid, $password, 'denied')['status']);
			$tracking = $this->createMock(\OCA\KanzleiCheck\Db\SyncWshareMapper::class);
			$tracked = null;
			$tracking->expects($this->once())->method('insert')->willReturnCallback(function ($row) use (&$tracked) {
				$tracked = $row;
				return $row;
			});
			$flags = new \OCA\KanzleiCheck\Service\FolderWriteFlagService(
				$this->createMock(\OCA\KanzleiCheck\Db\OrgWfoldMapper::class), $tracking,
				$this->createMock(\OCA\KanzleiCheck\Db\SyncBindingMapper::class),
				new DocumentService($root, $this->createMock(SettingsService::class)),
				$manager, $this->createMock(\OCA\KanzleiCheck\Service\AuditService::class),
				$this->createMock(\OCA\KanzleiCheck\Db\IdentityMapper::class),
				Server::get(\OCP\IDBConnection::class),
			);
			$flags->provisionSubshare($ownerUid, 7, $clientUid, $writable);
			// FM-09 contract: the flagged node mounts as its own writable share;
			// the same path inside the ro parent tree stays read-only by design
			// (share-union applies per mount path, not per node).
			$put = $this->dav('PUT', $base . '/Writable/allowed.txt', $clientUid, $password, 'First version');
			$managed = $tracked ? $manager->getShareById(\OCA\KanzleiCheck\Support\SyncShareRef::fullId($tracked->getShareId())) : null;
			$this->assertNotNull($managed);
			$writeBase = '/remote.php/dav/files/' . rawurlencode($clientUid) . $managed->getTarget();
			$this->assertSame(201, $this->dav('PUT', $writeBase . '/allowed.txt', $clientUid, $password, 'First version')['status']);
			$this->assertSame('First version', $writable->get('allowed.txt')->getContent());
			$this->assertSame(200, $this->dav('GET', $writeBase . '/allowed.txt', $clientUid, $password)['status']);
			$this->assertSame(204, $this->dav('PUT', $writeBase . '/allowed.txt', $clientUid, $password, 'Updated')['status']);
			$this->assertSame('Updated', $writable->get('allowed.txt')->getContent());
			$this->assertSame(403, $this->dav('DELETE', $base . '/Read-only/download.txt', $clientUid, $password)['status']);
			$this->assertSame(204, $this->dav('DELETE', $writeBase . '/allowed.txt', $clientUid, $password)['status']);
			$this->assertFalse($writable->nodeExists('allowed.txt'));
			$this->assertSame('Readable client content', $readonly->get('download.txt')->getContent());
			$this->assertSame(403, $put['status'], 'the ro parent mount must never widen to writable — writes only flow through the managed ' . $managed->getTarget() . ' mount: ' . $put['body']);
		} finally {
			if ($client) {
				$client->delete();
			}
			$owner->delete();
		}
	}

	public function concurrentWorker(int $rootId, int $folderId): void
	{
		$org = new Org();
		$org->setId(7);
		$org->setName('Client');
		$org->setKind('company');
		$org->setFolderId($folderId);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($org);
		$settings = $this->createMock(SettingsService::class);
		$settings->method('get')->willReturnCallback(fn ($key) => $key === 'docs_root_id' ? (string)$rootId : '');
		$settings->method('getNullable')->willReturn(null);
		$paths = ['Concurrent'];
		for ($i = 0; $i < 30; $i++) {
			$paths[] = 'Concurrent/Branch-' . $i;
		}
		$settings->method('getList')->willReturnCallback(fn ($key) => $key === 'docs_folder_template' ? $paths : []);
		$service = new DocumentService(Server::get(IRootFolder::class), $settings, $orgs);
		fwrite(STDOUT, "READY\n");
		fgets(STDIN);
		fwrite(STDOUT, json_encode($service->skeletonEnsure(7, 'apply')) . "\n");
	}

	private function concurrentApplies(int $rootId, int $folderId): void
	{
		$code = 'require ' . var_export(dirname(__DIR__, 2) . '/vendor/autoload.php', true) . ';require ' . var_export(dirname(__DIR__) . '/bootstrap.php', true) . ';require ' . var_export(__FILE__, true)
			. ';(new \\OCA\\KanzleiCheck\\Tests\\Integration\\FolderSkeletonStorageTest("testRealStorageCreationRetryAndAdditiveYearChange"))->concurrentWorker((int)$argv[1],(int)$argv[2]);';
		$workers = [];
		try {
			for ($i = 0; $i < 2; $i++) {
				$pipes = [];
				$process = proc_open([PHP_BINARY, '-r', $code, (string)$rootId, (string)$folderId],
					[0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
				$this->assertIsResource($process);
				$workers[] = [$process, $pipes];
				stream_set_timeout($pipes[1], 30);
			}
			foreach ($workers as [$process, $pipes]) {
				do {
					$line = fgets($pipes[1]);
					$this->assertNotFalse($line, 'Concurrent worker did not become ready');
				} while (trim($line) !== 'READY');
			}
			foreach ($workers as [$process, $pipes]) {
				fwrite($pipes[0], "GO\n");
				fflush($pipes[0]);
			}
			foreach ($workers as [$process, $pipes]) {
				$line = (string)fgets($pipes[1]);
				$result = json_decode($line, true);
				$this->assertIsArray($result, $line . stream_get_contents($pipes[2]));
				$this->assertSame(0, $result['failed'], json_encode($result));
			}
		} finally {
			foreach ($workers as [$process, $pipes]) {
				foreach ($pipes as $pipe) {
					fclose($pipe);
				}
				proc_terminate($process);
				proc_close($process);
			}
		}
	}

	private function dav(string $method, string $path, string $uid, string $password, ?string $body = null): array
	{
		$curl = curl_init('http://localhost' . str_replace(' ', '%20', $path));
		curl_setopt_array($curl, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_USERPWD => $uid . ':' . $password,
			CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 30]);
		if ($body !== null) {
			curl_setopt($curl, CURLOPT_POSTFIELDS, $body);
		}
		$content = curl_exec($curl);
		$this->assertNotFalse($content, curl_error($curl));
		return ['status' => curl_getinfo($curl, CURLINFO_HTTP_CODE), 'body' => $content];
	}

	public function testRealStorageCreationRetryAndAdditiveYearChange(): void
	{
		$users = Server::get(IUserManager::class);
		$uid = 'kzc_folderproof_' . bin2hex(random_bytes(6));
		$user = $users->createUser($uid, bin2hex(random_bytes(24)));
		$this->assertNotFalse($user);
		try {
			$root = Server::get(IRootFolder::class);
			$docsRoot = $root->getUserFolder($uid)->newFolder('Folder-proof');
			$orgFolder = $docsRoot->newFolder('Client');
			$org = new Org();
			$org->setId(7);
			$org->setName('Client');
			$org->setKind('company');
			$org->setFolderId($orgFolder->getId());
			$orgs = $this->createMock(OrgMapper::class);
			$orgs->method('find')->with(7)->willReturn($org);
			$settings = $this->createMock(SettingsService::class);
			$settings->method('get')->willReturnCallback(fn ($key) => $key === 'docs_root_id' ? (string)$docsRoot->getId() : '');
			$settings->method('getNullable')->willReturn(null);
			$paths = ['2026', '2026/January'];
			$settings->method('getList')->willReturnCallback(function ($key) use (&$paths) {
				return $key === 'docs_folder_template' ? $paths : [];
			});
			$service = new DocumentService($root, $settings, $orgs);
			$this->assertSame(2, $service->skeletonEnsure(7, 'preview')['wouldCreate']);
			$this->assertFalse($orgFolder->nodeExists('Dokumente'));
			$this->assertSame(2, $service->skeletonEnsure(7, 'apply')['created']);
			$published = $orgFolder->get('Dokumente');
			$file = $published->get('2026/January')->newFile('retained.txt', 'Keep this content');
			$published->newFolder('Client-specific');
			$this->assertSame(0, $service->skeletonEnsure(7, 'apply')['created']);
			$paths = ['2027', '2027/January'];
			$this->assertSame(2, $service->skeletonEnsure(7, 'apply')['created']);
			$this->assertTrue($published->nodeExists('2027/January'));
			$this->assertTrue($published->nodeExists('Client-specific'));
			$this->assertSame('Keep this content', $file->getContent());
			$this->assertSame(0, $service->skeletonEnsure(7, 'apply')['created']);
			$this->assertCount(3, $published->getDirectoryListing());
			$published->newFile('Conflict', 'Do not overwrite');
			$paths = ['Conflict', 'Conflict/Child', 'Healthy'];
			$result = $service->skeletonEnsure(7, 'apply');
			$this->assertSame(1, $result['failed']);
			$this->assertSame(1, $result['skipped']);
			$this->assertSame(1, $result['created']);
			$this->assertSame('Do not overwrite', $published->get('Conflict')->getContent());
			$this->assertTrue($published->nodeExists('Healthy'));
			$paths = ['{year}', '{year}/January'];
			$year = 2028;
			$yearService = $this->getMockBuilder(DocumentService::class)
				->setConstructorArgs([$root, $settings, $orgs])
				->onlyMethods(['expandedTemplatePaths'])->getMock();
			$yearService->method('expandedTemplatePaths')->willReturnCallback(function ($ignored = null, $kind = null) use ($service, &$year) {
				return $service->expandedTemplatePaths($year, $kind);
			});
			$settings->method('getBool')->willReturn(true);
			$orgs->method('findAllOrdered')->willReturn([$org]);
			$job = new \OCA\KanzleiCheck\BackgroundJob\FolderSkeletonJob(
				$this->createMock(\OCP\AppFramework\Utility\ITimeFactory::class),
				$orgs, $yearService, $settings,
				$this->createMock(\OCA\KanzleiCheck\Service\AuditService::class),
				$this->createMock(\Psr\Log\LoggerInterface::class),
			);
			$run = new \ReflectionMethod($job, 'run');
			$run->invoke($job, null);
			$this->assertTrue($published->nodeExists('2028/January'));
			$year = 2029;
			$run->invoke($job, null);
			$this->assertTrue($published->nodeExists('2029/January'));
			$this->assertTrue($published->nodeExists('2028/January'));
			$this->assertSame('Keep this content', $file->getContent());
			$count = count($published->getDirectoryListing());
			$run->invoke($job, null);
			$this->assertCount($count, $published->getDirectoryListing());
			$this->concurrentApplies($docsRoot->getId(), $orgFolder->getId());
			$this->assertCount(30, $published->get('Concurrent')->getDirectoryListing());
			for ($i = 0; $i < 30; $i++) {
				$this->assertTrue($published->nodeExists('Concurrent/Branch-' . $i));
			}
		} finally {
			$user->delete();
		}
	}

	public function concurrentFirstTimeWorker(int $rootId, string $orgName): void
	{
		$org = new Org();
		$org->setId(77);
		$org->setName($orgName);
		$org->setKind('company');
		$org->setFolderId(null);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($org);
		$settings = $this->createMock(SettingsService::class);
		$settings->method('get')->willReturnCallback(fn ($key) => $key === 'docs_root_id' ? (string)$rootId : '');
		$settings->method('getNullable')->willReturn(null);
		$paths = ['00_Inbox', '01_Docs', '01_Docs/Sub', '02_Buchhaltung 2026', '02_Buchhaltung 2026/05_Loehne'];
		$settings->method('getList')->willReturnCallback(fn ($key) => $key === 'docs_folder_template' ? $paths : []);
		$service = new DocumentService(Server::get(IRootFolder::class), $settings, $orgs);
		fwrite(STDOUT, "READY\n");
		fflush(STDOUT);
		fgets(STDIN);
		fwrite(STDOUT, json_encode($service->skeletonEnsure(77, 'apply')) . "\n");
		fflush(STDOUT);
	}

	public function testConcurrentFirstTimeCreationCreatesOneCanonicalRoot(): void
	{
		$users = Server::get(IUserManager::class);
		$uid = 'kzc_first_' . bin2hex(random_bytes(6));
		$user = $users->createUser($uid, bin2hex(random_bytes(24)));
		$this->assertNotFalse($user);
		try {
			$root = Server::get(IRootFolder::class);
			$docsRoot = $root->getUserFolder($uid)->newFolder('Docs');
			$orgName = 'New Client';
			$code = 'require ' . var_export(dirname(__DIR__, 2) . '/vendor/autoload.php', true) . ';require ' . var_export(dirname(__DIR__) . '/bootstrap.php', true) . ';require ' . var_export(__FILE__, true)
				. ';(new \\OCA\\KanzleiCheck\\Tests\\Integration\\FolderSkeletonStorageTest("testRealStorageCreationRetryAndAdditiveYearChange"))->concurrentFirstTimeWorker((int)$argv[1],(string)$argv[2]);';
			$workers = [];
			try {
				for ($i = 0; $i < 2; $i++) {
					$pipes = [];
					$process = proc_open([PHP_BINARY, '-r', $code, (string)$docsRoot->getId(), $orgName],
						[0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
					$this->assertIsResource($process);
					stream_set_timeout($pipes[1], 120);
					$workers[] = [$process, $pipes];
				}
				foreach ($workers as [$process, $pipes]) {
					do {
						$line = fgets($pipes[1]);
						$this->assertNotFalse($line, 'Concurrent worker did not become ready: ' . stream_get_contents($pipes[2]));
					} while (trim($line) !== 'READY');
				}
				foreach ($workers as [$process, $pipes]) {
					fwrite($pipes[0], "GO\n");
					fflush($pipes[0]);
				}
				foreach ($workers as [$process, $pipes]) {
					$line = (string)fgets($pipes[1]);
					$result = json_decode($line, true);
					$this->assertIsArray($result, $line . stream_get_contents($pipes[2]));
					$this->assertSame(0, $result['failed'], json_encode($result));
					$this->assertGreaterThan(0, $result['created'] + $result['skipped']);
				}
			} finally {
				foreach ($workers as [$process, $pipes]) {
					foreach ($pipes as $pipe) {
						@fclose($pipe);
					}
					@proc_terminate($process);
					@proc_close($process);
				}
			}
			$names = array_values(array_map(static fn ($n) => $n->getName(), $docsRoot->getDirectoryListing()));
			$orgFolders = array_values(array_filter($names, static fn ($n) => str_starts_with($n, 'new-client-77')));
			$this->assertCount(1, $orgFolders, 'expected one canonical org folder, got: ' . json_encode($names));
			$orgFolder = $docsRoot->get($orgFolders[0]);
			$this->assertTrue($orgFolder->nodeExists('Dokumente'));
			$published = $orgFolder->get('Dokumente');
			foreach (['00_Inbox', '01_Docs', '01_Docs/Sub', '02_Buchhaltung 2026', '02_Buchhaltung 2026/05_Loehne'] as $path) {
				$this->assertTrue($published->nodeExists($path), 'missing ' . $path);
			}
			$this->assertCount(1, $published->get('01_Docs')->getDirectoryListing());
			// safe retry after partial failure: a file blocks one path, siblings + retry recover
			$published->newFile('Blocked', 'keep me');
			$settings = $this->createMock(SettingsService::class);
			$settings->method('get')->willReturnCallback(fn ($key) => $key === 'docs_root_id' ? (string)$docsRoot->getId() : '');
			$settings->method('getNullable')->willReturn(null);
			$settings->method('getList')->willReturnCallback(fn ($key) => $key === 'docs_folder_template'
				? ['Blocked', 'Blocked/Sub', 'AfterRetry'] : []);
			$org = new Org();
			$org->setId(77);
			$org->setName($orgName);
			$org->setKind('company');
			$org->setFolderId($orgFolder->getId());
			$orgs = $this->createMock(OrgMapper::class);
			$orgs->method('find')->willReturn($org);
			$svc = new DocumentService($root, $settings, $orgs);
			$partial = $svc->skeletonEnsure(77, 'apply');
			$this->assertSame(1, $partial['failed']);
			$this->assertSame(1, $partial['created']); // AfterRetry
			$this->assertSame('keep me', $published->get('Blocked')->getContent());
			$this->assertTrue($published->nodeExists('AfterRetry'));
			// retry after fixing the blocking file
			$published->get('Blocked')->delete();
			$retry = $svc->skeletonEnsure(77, 'apply');
			$this->assertSame(0, $retry['failed']);
			$this->assertTrue($published->nodeExists('Blocked/Sub'));
		} finally {
			$user->delete();
		}
	}
}