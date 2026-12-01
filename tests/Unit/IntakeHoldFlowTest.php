<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\IntakeHold;
use OCA\KanzleiCheck\Db\IntakeHoldMapper;
use OCA\KanzleiCheck\Db\IntakeMapper;
use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\ChatService;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\IntakeHoldService;
use OCA\KanzleiCheck\Service\IntakeMailService;
use OCA\KanzleiCheck\Service\IntakeService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCA\KanzleiCheck\Service\TokenService;
use OCA\KanzleiCheck\Service\UploadService;
use OCP\Files\IAppData;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/**
 * Hold-queue evidence + decide lifecycle (US-P24 follow-up):
 * sender/subject/body persist bounded on the row, the chat dedupe key fits
 * the clientUuid wire contract, buffered files list sorted for the API, and
 * accept posts the held body into the client conversation post-commit —
 * best-effort, never un-deciding the hold.
 */
class IntakeHoldFlowTest extends TestCase
{
	private function intakeService(IntakeHoldMapper $holds): IntakeService
	{
		$intake = $this->createMock(IntakeMapper::class);
		$settings = $this->createMock(SettingsService::class);
		$settings->method('get')->willReturnCallback(static fn(string $k) => $k === 'inbound_secret' ? 's3cr3t' : '');
		return new IntakeService($intake, $holds, $settings, new TokenService(), $this->createMock(AuditService::class));
	}

	public function testHoldStoresReviewMetadata(): void
	{
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('existsByMsgHash')->willReturn(false);
		$captured = null;
		$holds->method('insert')->willReturnCallback(function (IntakeHold $h) use (&$captured) {
			$captured = $h;
			return $h;
		});
		$svc = $this->intakeService($holds);
		$out = $svc->hold(7, str_repeat('a', 64), str_repeat('b', 64), '  sender@example.org ', '  Betreff mit Luft  ', '  Hallo Welt  ');
		$this->assertSame($captured, $out);
		$this->assertSame(7, $out->getOrgId());
		$this->assertSame(str_repeat('a', 64), $out->getMsgHash());
		$this->assertSame(str_repeat('b', 64), $out->getSenderHash());
		$this->assertSame('sender@example.org', $out->getSender());
		$this->assertSame('Betreff mit Luft', $out->getSubject());
		$this->assertSame('Hallo Welt', $out->getBody());
		$this->assertSame('held', $out->getState());
		$this->assertInstanceOf(\DateTimeImmutable::class, $out->getReceivedAt());
	}

	public function testHoldCapsOverlongMetadataBeforeInsert(): void
	{
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('existsByMsgHash')->willReturn(false);
		$holds->method('insert')->willReturnArgument(0);
		$svc = $this->intakeService($holds);
		$out = $svc->hold(7, str_repeat('c', 64), str_repeat('d', 64), str_repeat('s', 999), str_repeat('t', 999), str_repeat('b', 9999));
		$this->assertSame(320, mb_strlen((string)$out->getSender()));
		$this->assertSame(500, mb_strlen((string)$out->getSubject()));
		$this->assertSame(ChatService::MAX_BODY, mb_strlen((string)$out->getBody()));
		// multibyte: cap is in CHARACTERS (mb_substr), not bytes — substr on the
		// same input would land ~250 ä-chars in 500 bytes and fail this assert
		$out = $svc->hold(7, str_repeat('e', 64), str_repeat('f', 64), null, str_repeat('ä', 600), null);
		$this->assertSame(500, mb_strlen((string)$out->getSubject()));
	}

	public function testHoldNullMetadataStaysNull(): void
	{
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('existsByMsgHash')->willReturn(false);
		$holds->method('insert')->willReturnArgument(0);
		$svc = $this->intakeService($holds);
		$out = $svc->hold(7, str_repeat('e', 64), str_repeat('f', 64));
		$this->assertNull($out->getSender());
		$this->assertNull($out->getSubject());
		$this->assertNull($out->getBody());
	}

	public function testHoldDedupeSkipsInsert(): void
	{
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('existsByMsgHash')->willReturn(true);
		$holds->expects($this->never())->method('insert');
		$svc = $this->intakeService($holds);
		$this->assertNull($svc->hold(7, str_repeat('a', 64), str_repeat('b', 64), 'x@y.z'));
	}

	public function testChatDedupeKeyFitsClientUuidContract(): void
	{
		$hash = hash('sha256', 'any-message');
		$key = IntakeService::chatDedupeKey($hash);
		$this->assertSame(substr($hash, 0, 36), $key);
		// the wire contract ChatService::post enforces (kzc_message.client_uuid varchar(36))
		$this->assertMatchesRegularExpression('/^[0-9a-fA-F-]{36}$/', $key);
		$this->assertSame(36, strlen($key));
	}

	public function testHeaderTextDecodesMimeEncodedWords(): void
	{
		$this->assertNull(IntakeMailService::headerText(null));
		$this->assertNull(IntakeMailService::headerText('   '));
		$this->assertSame('Plain subject', IntakeMailService::headerText('Plain subject'));
		$this->assertSame('padded', IntakeMailService::headerText('  padded  '));
		$this->assertSame('Rechnung für September', IntakeMailService::headerText('=?UTF-8?Q?Rechnung_f=C3=BCr_September?='));
		$this->assertSame('Grüße', IntakeMailService::headerText('=?UTF-8?B?R3LDvMOfZQ==?='));
	}

	private function holdSvc(array $over = []): array
	{
		$holds = $over['holds'] ?? $this->createMock(IntakeHoldMapper::class);
		$orgs = $over['orgs'] ?? $this->createMock(OrgMapper::class);
		$uploads = $over['uploads'] ?? $this->createMock(UploadService::class);
		$docs = $over['docs'] ?? $this->createMock(DocumentService::class);
		$audit = $over['audit'] ?? $this->createMock(AuditService::class);
		$appData = $over['appData'] ?? $this->createMock(IAppData::class);
		$logger = $over['logger'] ?? $this->createMock(LoggerInterface::class);
		$chat = $over['chat'] ?? $this->createMock(ChatService::class);
		$db = $over['db'] ?? $this->createMock(IDBConnection::class);
		return [new IntakeHoldService($holds, $orgs, $uploads, $docs, $audit, $appData, $logger, $chat, $db), $holds, $orgs, $docs, $appData, $chat, $db, $audit];
	}

	private function heldRow(array $props = []): IntakeHold
	{
		$h = new IntakeHold();
		$h->setOrgId(3);
		$h->setMsgHash(str_repeat('1a2b3c', 11));
		$h->setSenderHash(str_repeat('9f', 32));
		$h->setReceivedAt(new \DateTimeImmutable());
		$h->setState($props['state'] ?? 'held');
		$h->setSender(array_key_exists('sender', $props) ? $props['sender'] : 'x@y.z');
		$h->setSubject(array_key_exists('subject', $props) ? $props['subject'] : 'Subj');
		$h->setBody(array_key_exists('body', $props) ? $props['body'] : 'Mail body text');
		return $h;
	}

	public function testBufferedFilesSortedWithSizes(): void
	{
		$appData = $this->createMock(IAppData::class);
		$holdsRoot = $this->createMock(ISimpleFolder::class);
		$dir = $this->createMock(ISimpleFolder::class);
		$appData->method('getFolder')->with('holds')->willReturn($holdsRoot);
		$holdsRoot->method('getFolder')->with('11')->willReturn($dir);
		$f = function (string $n, int $s) {
			$m = $this->createMock(ISimpleFile::class);
			$m->method('getName')->willReturn($n);
			$m->method('getSize')->willReturn($s);
			return $m;
		};
		// a stray subfolder in the quarantine dir must be skipped, not listed
		$dir->method('getDirectoryListing')->willReturn([$f('zzz.pdf', 300), $this->createMock(ISimpleFolder::class), $f('aaa.pdf', 100), $f('mmm.pdf', 200)]);
		[$svc] = $this->holdSvc(['appData' => $appData]);
		$files = $svc->bufferedFiles(11);
		$this->assertSame(['aaa.pdf', 'mmm.pdf', 'zzz.pdf'], array_column($files, 'name'));
		$this->assertSame([100, 200, 300], array_column($files, 'size'));
	}

	public function testBufferedFilesEmptyWithoutDir(): void
	{
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willThrowException(new \RuntimeException('no appdata'));
		[$svc] = $this->holdSvc(['appData' => $appData]);
		$this->assertSame([], $svc->bufferedFiles(99));
	}

	public function testAcceptPostsHeldBodyToChatPostCommit(): void
	{
		$hold = $this->heldRow();
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->with(5)->willReturn($hold);
		$holds->expects($this->once())->method('update');
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(false); // isolates decide: no file ops
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willThrowException(new \RuntimeException('no appdata'));
		$chat = $this->createMock(ChatService::class);
		$chat->expects($this->once())->method('post')->with(
			3,
			'intake:' . str_repeat('9f', 32),
			'client',
			'Mail body text',
			IntakeService::chatDedupeKey($hold->getMsgHash()),
			null,
		);
		$db = $this->createMock(IDBConnection::class);
		$db->expects($this->once())->method('beginTransaction');
		$db->expects($this->once())->method('commit');
		$db->expects($this->never())->method('rollBack');
		$audit = $this->createMock(AuditService::class);
		$audit->expects($this->once())->method('log')->with('admin', 'intake_hold.accept', 'intake_hold', 5, $this->callback(static fn(array $ctx) => array_key_exists('stored', $ctx) && array_key_exists('failed', $ctx)));
		[$svc] = $this->holdSvc(['holds' => $holds, 'docs' => $docs, 'appData' => $appData, 'chat' => $chat, 'db' => $db, 'audit' => $audit]);
		$res = $svc->accept('admin', 5);
		$this->assertTrue($res['bodyPosted']);
		$this->assertSame(0, $res['stored']);
		$this->assertSame(0, $res['failed']);
		$this->assertSame([], $res['errors']);
		$this->assertSame('accepted', $hold->getState());
		$this->assertSame('admin', $hold->getReviewedBy());
		$this->assertInstanceOf(\DateTimeImmutable::class, $hold->getReviewedAt());
	}

	public function testAcceptFilesBufferedAttachmentsIntoEingang(): void
	{
		$hold = $this->heldRow(['body' => null]);
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$org = new Org();
		$org->setName('Fixture Org');
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->with(3)->willReturn($org);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(true);
		$orgFolder = $this->createMock(\OCP\Files\Folder::class);
		$eingang = $this->createMock(\OCP\Files\Folder::class);
		$docs->method('orgFolder')->willReturn($orgFolder);
		$docs->method('ensureSubFolder')->with($orgFolder, DocumentService::DIR_INBOX)->willReturn($eingang);
		$appData = $this->createMock(IAppData::class);
		$root = $this->createMock(ISimpleFolder::class);
		$dir = $this->createMock(ISimpleFolder::class);
		$appData->method('getFolder')->willReturn($root);
		$root->method('getFolder')->willReturn($dir);
		$file = function (string $name) {
			$m = $this->createMock(ISimpleFile::class);
			$m->method('getName')->willReturn($name);
			$m->method('read')->willReturnCallback(static function () {
				$mem = fopen('php://memory', 'rb+');
				fwrite($mem, 'payload');
				rewind($mem);
				return $mem;
			});
			return $m;
		};
		// a folder node in the listing must be skipped, not treated as a file
		$dir->method('getDirectoryListing')->willReturn([$this->createMock(ISimpleFolder::class), $file('b.pdf'), $file('a.pdf')]);
		$dir->expects($this->once())->method('delete'); // quarantine wiped after accept
		$uploads = $this->createMock(UploadService::class);
		$uploads->method('maxBytes')->willReturn(25 * 1024 * 1024);
		// every buffered file is validated before it is stored — the guard must run
		$uploads->expects($this->exactly(2))->method('validateFile');
		$uploads->expects($this->exactly(2))->method('store')->with(
			$eingang,
			3,
			'intake:' . str_repeat('9f', 32),
			$this->anything(),
			$this->logicalOr($this->equalTo('a.pdf'), $this->equalTo('b.pdf')),
			'intake',
			'per E-Mail (freigegeben)',
		);
		[$svc] = $this->holdSvc(['holds' => $holds, 'orgs' => $orgs, 'docs' => $docs, 'appData' => $appData, 'uploads' => $uploads]);
		$res = $svc->accept('admin', 5);
		$this->assertSame(2, $res['stored']);
		$this->assertSame(0, $res['failed']);
		$this->assertSame('accepted', $hold->getState());
	}

	public function testAcceptKeepsHeldOnPartialFileFailure(): void
	{
		$hold = $this->heldRow(['body' => 'please see attached']);
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$holds->expects($this->never())->method('update'); // hold must NOT settle
		$org = new Org();
		$org->setName('Fixture Org');
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($org);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(true);
		$orgFolder = $this->createMock(\OCP\Files\Folder::class);
		$eingang = $this->createMock(\OCP\Files\Folder::class);
		$docs->method('orgFolder')->willReturn($orgFolder);
		$docs->method('ensureSubFolder')->willReturn($eingang);
		$appData = $this->createMock(IAppData::class);
		$root = $this->createMock(ISimpleFolder::class);
		$dir = $this->createMock(ISimpleFolder::class);
		$dir->expects($this->never())->method('delete'); // buffer stays — retry or explicit discard
		$appData->method('getFolder')->willReturn($root);
		$root->method('getFolder')->willReturn($dir);
		$ok = $this->createMock(ISimpleFile::class);
		$ok->method('getName')->willReturn('a.pdf');
		$ok->method('read')->willReturnCallback(static function () {
			$mem = fopen('php://memory', 'rb+');
			fwrite($mem, 'payload');
			rewind($mem);
			return $mem;
		});
		$ok->expects($this->once())->method('delete'); // stored file leaves quarantine
		$bad = $this->createMock(ISimpleFile::class);
		$bad->method('getName')->willReturn('b.pdf');
		$bad->method('read')->willReturnCallback(static function () {
			$mem = fopen('php://memory', 'rb+');
			fwrite($mem, 'payload');
			rewind($mem);
			return $mem;
		});
		$bad->expects($this->never())->method('delete'); // failed file stays quarantined
		$dir->method('getDirectoryListing')->willReturn([$ok, $bad]);
		$uploads = $this->createMock(UploadService::class);
		$uploads->method('maxBytes')->willReturn(25 * 1024 * 1024);
		$uploads->method('store')->willReturnCallback(static function ($e, $orgId, $actor, $tmp, $name) {
			if ($name === 'b.pdf') {
				throw new \RuntimeException('rejected');
			}
			\PHPUnit\Framework\Assert::assertGreaterThan(0, filesize($tmp), 'stored tmp must carry the buffered bytes');
			return [];
		});
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('kanzleicheck hold accept file failed', ['file' => 'b.pdf', 'e' => 'rejected']);
		$chat = $this->createMock(ChatService::class);
		$chat->expects($this->never())->method('post'); // body only posts on full accept
		[$svc] = $this->holdSvc(['holds' => $holds, 'orgs' => $orgs, 'docs' => $docs, 'appData' => $appData, 'uploads' => $uploads, 'chat' => $chat, 'logger' => $logger]);
		$res = $svc->accept('admin', 5);
		$this->assertSame(1, $res['stored']);
		$this->assertSame(1, $res['failed']);
		$this->assertSame(['b.pdf'], $res['errors']);
		$this->assertSame('held', $hold->getState());
		$this->assertSame('held', $res['state']);
		$this->assertFalse($res['bodyPosted']);
	}

	public function testAcceptSurvivesChatFailure(): void
	{
		$hold = $this->heldRow();
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(false);
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willThrowException(new \RuntimeException('no appdata'));
		$chat = $this->createMock(ChatService::class);
		$chat->method('post')->willThrowException(new \RuntimeException('rate limited'));
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('kanzleicheck hold body post failed', $this->callback(static fn(array $c) => array_key_exists('hold', $c) && ($c['e'] ?? null) === 'rate limited'));
		$db = $this->createMock(IDBConnection::class);
		$db->expects($this->once())->method('commit');
		[$svc] = $this->holdSvc(['holds' => $holds, 'docs' => $docs, 'appData' => $appData, 'chat' => $chat, 'db' => $db, 'logger' => $logger]);
		$res = $svc->accept('admin', 5);
		// chat post failing must never un-accept the decide
		$this->assertFalse($res['bodyPosted']);
		$this->assertSame('accepted', $hold->getState());
	}

	public function testAcceptSkipsStoreWhenOrgMissing(): void
	{
		$hold = $this->heldRow(['body' => null]);
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn(null); // org deleted between hold and decide
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(true);
		$appData = $this->createMock(IAppData::class);
		$root = $this->createMock(ISimpleFolder::class);
		$dir = $this->createMock(ISimpleFolder::class);
		$appData->method('getFolder')->willReturn($root);
		$root->method('getFolder')->willReturn($dir);
		$file = $this->createMock(ISimpleFile::class);
		// folder nodes are skipped, files count as unfiled
		$dir->method('getDirectoryListing')->willReturn([$this->createMock(ISimpleFolder::class), $file]);
		$uploads = $this->createMock(UploadService::class);
		$uploads->expects($this->never())->method('store'); // no org → nothing is filed
		$holds->expects($this->never())->method('update'); // hold must NOT settle — its files would be lost
		$dir->expects($this->never())->method('delete');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->once())->method('warning')->with('kanzleicheck hold accept deferred — no file destination', $this->callback(static fn(array $c) => ($c['hold'] ?? null) === 5 && ($c['files'] ?? null) === 1));
		[$svc] = $this->holdSvc(['holds' => $holds, 'orgs' => $orgs, 'docs' => $docs, 'appData' => $appData, 'uploads' => $uploads, 'logger' => $logger]);
		$res = $svc->accept('admin', 5);
		$this->assertSame(0, $res['stored']);
		$this->assertSame(1, $res['failed']);
		$this->assertSame('held', $hold->getState());
		$this->assertSame('held', $res['state']);
		$this->assertFalse($res['bodyPosted']);
	}

	public function testAcceptSkipsStoreWhenDocsRootUnhealthy(): void
	{
		$hold = $this->heldRow(['body' => null]);
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$org = new Org();
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($org);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(false); // documents root broken
		$appData = $this->createMock(IAppData::class);
		$root = $this->createMock(ISimpleFolder::class);
		$dir = $this->createMock(ISimpleFolder::class);
		$appData->method('getFolder')->willReturn($root);
		$root->method('getFolder')->willReturn($dir);
		$dir->method('getDirectoryListing')->willReturn([$this->createMock(ISimpleFile::class)]);
		$uploads = $this->createMock(UploadService::class);
		$uploads->expects($this->never())->method('store'); // broken root → nothing is filed
		$holds->expects($this->never())->method('update');
		$dir->expects($this->never())->method('delete');
		[$svc] = $this->holdSvc(['holds' => $holds, 'orgs' => $orgs, 'docs' => $docs, 'appData' => $appData, 'uploads' => $uploads]);
		$res = $svc->accept('admin', 5);
		$this->assertSame(0, $res['stored']);
		$this->assertSame(1, $res['failed']);
		$this->assertSame('held', $hold->getState());
		$this->assertSame('held', $res['state']);
	}

	public function testAcceptSkipsChatForWhitespaceOnlyBody(): void
	{
		$hold = $this->heldRow(['body' => " \n\t "]);
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(false);
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willThrowException(new \RuntimeException('no appdata'));
		$chat = $this->createMock(ChatService::class);
		$chat->expects($this->never())->method('post');
		[$svc] = $this->holdSvc(['holds' => $holds, 'docs' => $docs, 'appData' => $appData, 'chat' => $chat]);
		$res = $svc->accept('admin', 5);
		$this->assertFalse($res['bodyPosted']);
	}

	public function testAcceptSkipsChatForEmptyBody(): void
	{
		$hold = $this->heldRow(['body' => null]);
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('rootHealthy')->willReturn(false);
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willThrowException(new \RuntimeException('no appdata'));
		$chat = $this->createMock(ChatService::class);
		$chat->expects($this->never())->method('post');
		[$svc] = $this->holdSvc(['holds' => $holds, 'docs' => $docs, 'appData' => $appData, 'chat' => $chat]);
		$res = $svc->accept('admin', 5);
		$this->assertFalse($res['bodyPosted']);
	}

	public function testDecideOnSettledHoldThrowsNotFoundAndRollsBack(): void
	{
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($this->heldRow(['state' => 'accepted']));
		$holds->expects($this->never())->method('update');
		$db = $this->createMock(IDBConnection::class);
		$db->expects($this->once())->method('rollBack');
		$db->expects($this->never())->method('commit');
		[$svc] = $this->holdSvc(['holds' => $holds, 'db' => $db]);
		$this->expectException(NotFoundException::class);
		$svc->accept('admin', 5);
	}

	public function testDiscardMarksRowAndClearsBuffer(): void
	{
		$hold = $this->heldRow();
		$holds = $this->createMock(IntakeHoldMapper::class);
		$holds->method('findForUpdate')->willReturn($hold);
		$holds->expects($this->once())->method('update');
		$appData = $this->createMock(IAppData::class);
		$root = $this->createMock(ISimpleFolder::class);
		$dir = $this->createMock(ISimpleFolder::class);
		$appData->method('getFolder')->willReturn($root);
		$root->method('getFolder')->willReturn($dir);
		$dir->expects($this->once())->method('delete');
		$db = $this->createMock(IDBConnection::class);
		$db->expects($this->once())->method('beginTransaction');
		$db->expects($this->once())->method('commit');
		[$svc, , , , , , , $audit] = $this->holdSvc(['holds' => $holds, 'appData' => $appData, 'db' => $db]);
		$audit->expects($this->once())->method('log')->with('admin', 'intake_hold.discard', 'intake_hold', 5);
		$svc->discard('admin', 5);
		$this->assertSame('discarded', $hold->getState());
		$this->assertSame('admin', $hold->getReviewedBy());
		$this->assertInstanceOf(\DateTimeImmutable::class, $hold->getReviewedAt());
	}
}
