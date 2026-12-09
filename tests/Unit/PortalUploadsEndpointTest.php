<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Controller\PortalApiController;
use OCA\KanzleiCheck\Db\Identity;
use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\Upload;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCP\IRequest;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

/**
 * portalApi#uploads — the "Sent to the office" ledger behind the Dokumente
 * view. Membership gate is the only authorization (uniform 404), rows map
 * to client-safe fields only (never fileId/sha256/integrity), and the
 * uploader display name resolves once per distinct actor.
 */
final class PortalUploadsEndpointTest extends TestCase
{
	private function upload(array $row): Upload
	{
		$u = new Upload();
		$u->setId($row['id']);
		$u->setOrgId($row['orgId'] ?? 7);
		$u->setUploader($row['uploader']);
		$u->setFileName($row['fileName']);
		$u->setSizeBytes($row['size']);
		$u->setSha256($row['sha256'] ?? str_repeat('a', 64));
		$u->setFileId($row['fileId'] ?? 991);
		$u->setSource($row['source'] ?? 'portal');
		$u->setIsDuplicate($row['duplicate'] ?? false);
		$u->setState($row['state'] ?? 'neu');
		$u->setIntegrity('ok');
		$u->setCreatedAt(new \DateTimeImmutable('2026-12-09 10:11:12+00:00'));
		return $u;
	}

	private function controller(array $deps): PortalApiController
	{
		return new PortalApiController(
			'kanzleicheck',
			$deps['request'] ?? $this->createMock(IRequest::class),
			$deps['identities'],
			$deps['orgs'],
			$deps['orgService'] ?? $this->createMock(\OCA\KanzleiCheck\Service\OrgService::class),
			$deps['chat'] ?? $this->createMock(\OCA\KanzleiCheck\Service\ChatService::class),
			$deps['convs'] ?? $this->createMock(\OCA\KanzleiCheck\Db\ConversationMapper::class),
			$deps['messages'] ?? $this->createMock(\OCA\KanzleiCheck\Db\MessageMapper::class),
			$deps['tasks'] ?? $this->createMock(\OCA\KanzleiCheck\Service\TaskService::class),
			$deps['taskMapper'] ?? $this->createMock(\OCA\KanzleiCheck\Db\TaskMapper::class),
			$deps['requests'] ?? $this->createMock(\OCA\KanzleiCheck\Service\RequestService::class),
			$deps['requestMapper'] ?? $this->createMock(\OCA\KanzleiCheck\Db\DocRequestMapper::class),
			$deps['items'] ?? $this->createMock(\OCA\KanzleiCheck\Db\ReqItemMapper::class),
			$deps['approvals'] ?? $this->createMock(\OCA\KanzleiCheck\Service\ApprovalService::class),
			$deps['approvalMapper'] ?? $this->createMock(\OCA\KanzleiCheck\Db\ApprovalMapper::class),
			$deps['forms'] ?? $this->createMock(\OCA\KanzleiCheck\Db\PortalFormMapper::class),
			$deps['devices'] ?? $this->createMock(\OCA\KanzleiCheck\Db\DeviceMapper::class),
			$deps['uploads'],
			$deps['notify'] ?? $this->createMock(\OCA\KanzleiCheck\Db\NotifyMapper::class),
			$deps['intake'] ?? $this->createMock(\OCA\KanzleiCheck\Service\IntakeService::class),
			$deps['docs'] ?? $this->createMock(\OCA\KanzleiCheck\Service\DocumentService::class),
			$deps['presets'] ?? $this->createMock(\OCA\KanzleiCheck\Service\PresetCatalog::class),
			$deps['settings'] ?? $this->createMock(\OCA\KanzleiCheck\Service\SettingsService::class),
			$deps['notifyService'] ?? $this->createMock(\OCA\KanzleiCheck\Service\NotifyService::class),
			$deps['formService'] ?? $this->createMock(\OCA\KanzleiCheck\Service\FormService::class),
			$deps['mailOutbox'] ?? $this->createMock(\OCA\KanzleiCheck\Service\MailOutboxService::class),
			$deps['urls'] ?? $this->createMock(\OCP\IURLGenerator::class),
			$deps['actors'],
		);
	}

	private function signedIn(int $identityId, PortalApiController $c): void
	{
		$i = new Identity();
		$i->setId($identityId);
		$i->setDisplayName('Jonas Hansen');
		$c->setPortalIdentity($i, 'token');
	}

	private function memberOrg(): Org
	{
		$org = new Org();
		$org->setId(7);
		$org->setName('Bäckerei Hansen GmbH');
		$org->setState('active');
		return $org;
	}

	public function testNonMemberGetsUniform404(): void
	{
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(false);
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->expects($this->never())->method('find');
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		$uploads->expects($this->never())->method('findByOrg');
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		$c = $this->controller(compact('identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$this->expectException(NotFoundException::class);
		$c->uploads(7);
	}

	public function testInactiveOrgGetsUniform404(): void
	{
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$org = $this->memberOrg();
		$org->setState('archived');
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->willReturn($org);
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		$uploads->expects($this->never())->method('findByOrg');
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		$c = $this->controller(compact('identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$this->expectException(NotFoundException::class);
		$c->uploads(7);
	}

	public function testRowsMapToClientSafeFieldsOnly(): void
	{
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->willReturn($this->memberOrg());
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		$uploads->expects($this->once())
			->method('findByOrg')
			->with(7, 10)
			->willReturn([
				$this->upload(['id' => 9, 'uploader' => 'portal:1', 'fileName' => 'scan.pdf', 'size' => 2048, 'state' => 'eingesehen', 'duplicate' => true]),
				$this->upload(['id' => 8, 'uploader' => 'portal:2', 'fileName' => 'brief.pdf', 'size' => 512, 'state' => 'neu']),
				$this->upload(['id' => 7, 'uploader' => 'intake:8f0a', 'fileName' => 'mail.eml', 'size' => 10, 'state' => 'abgelegt']),
			]);
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		$actors->method('displayName')->willReturnMap([
			['portal:1', 'Jonas Hansen'],
			['portal:2', 'Petra Hansen'],
			['intake:8f0a', 'e-mail intake'],
		]);
		$c = $this->controller(compact('identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$res = $c->uploads(7);
		$data = $res->getData();
		$this->assertTrue($data['success']);
		$rows = $data['data']['uploads'];
		$this->assertCount(3, $rows);

		$this->assertSame([
			'id' => 9,
			'fileName' => 'scan.pdf',
			'size' => 2048,
			'createdAt' => '2026-12-09T10:11:12+00:00',
			'state' => 'eingesehen',
			'duplicate' => true,
			'mine' => true,
			'by' => 'Jonas Hansen',
		], $rows[0]);
		$this->assertFalse($rows[1]['mine']);
		$this->assertSame('Petra Hansen', $rows[1]['by']);
		$this->assertSame('e-mail intake', $rows[2]['by']);

		// Staff evidence never crosses to the client surface.
		foreach ($rows as $row) {
			foreach (['fileId', 'sha256', 'integrity', 'note', 'reviewedBy', 'orgId', 'source', 'uploader'] as $forbidden) {
				$this->assertArrayNotHasKey($forbidden, $row, "field $forbidden must not be exposed");
			}
		}
	}

	public function testBeforeCursorPagesOlderRowsAndReturnsTotal(): void
	{
		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(
			fn(string $key, $default = null) => $key === 'before' ? '42' : $default
		);
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->willReturn($this->memberOrg());
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		// The keyset cursor must reach the mapper verbatim — an id-only
		// predicate, no OFFSET.
		$uploads->expects($this->once())
			->method('findByOrg')
			->with(7, 10, '', 42)
			->willReturn([
				$this->upload(['id' => 41, 'uploader' => 'portal:1', 'fileName' => 'older.pdf', 'size' => 64]),
			]);
		$uploads->expects($this->once())
			->method('countByOrg')
			->with(7)
			->willReturn(45);
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		$actors->method('displayName')->willReturn('Jonas Hansen');
		$c = $this->controller(compact('request', 'identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$data = $c->uploads(7)->getData();
		$this->assertTrue($data['success']);
		$this->assertCount(1, $data['data']['uploads']);
		$this->assertSame(45, $data['data']['total']);
	}

	public function testInvalidBeforeFallsBackToNewestPage(): void
	{
		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(
			fn(string $key, $default = null) => $key === 'before' ? 'bogus' : $default
		);
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->willReturn($this->memberOrg());
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		$uploads->expects($this->once())
			->method('findByOrg')
			->with(7, 10, '', 0)
			->willReturn([]);
		$uploads->method('countByOrg')->willReturn(0);
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		$c = $this->controller(compact('request', 'identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$data = $c->uploads(7)->getData();
		$this->assertTrue($data['success']);
		$this->assertSame([], $data['data']['uploads']);
		$this->assertSame(0, $data['data']['total']);
	}

	public function testEmptyLedgerReturnsEmptyList(): void
	{
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->willReturn($this->memberOrg());
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		$uploads->method('findByOrg')->willReturn([]);
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		$actors->expects($this->never())->method('displayName');
		$c = $this->controller(compact('identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$data = $c->uploads(7)->getData();
		$this->assertTrue($data['success']);
		$this->assertSame([], $data['data']['uploads']);
	}

	public function testUploaderNamesResolveOncePerDistinctActor(): void
	{
		$identities = $this->createMock(\OCA\KanzleiCheck\Service\IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$orgs = $this->createMock(\OCA\KanzleiCheck\Db\OrgMapper::class);
		$orgs->method('find')->willReturn($this->memberOrg());
		$uploads = $this->createMock(\OCA\KanzleiCheck\Db\UploadMapper::class);
		$uploads->method('findByOrg')->willReturn([
			$this->upload(['id' => 3, 'uploader' => 'portal:2', 'fileName' => 'a.pdf', 'size' => 1]),
			$this->upload(['id' => 2, 'uploader' => 'portal:2', 'fileName' => 'b.pdf', 'size' => 2]),
			$this->upload(['id' => 1, 'uploader' => 'portal:1', 'fileName' => 'c.pdf', 'size' => 3]),
		]);
		$actors = $this->createMock(\OCA\KanzleiCheck\Service\ActorResolver::class);
		// two rows share portal:2 — displayName must be called once per actor,
		// not once per row (N+1 guard).
		$actors->expects($this->exactly(2))
			->method('displayName')
			->willReturnMap([
				['portal:2', 'Petra Hansen'],
				['portal:1', 'Jonas Hansen'],
			]);
		$c = $this->controller(compact('identities', 'orgs', 'uploads', 'actors'));
		$this->signedIn(1, $c);

		$rows = $c->uploads(7)->getData()['data']['uploads'];
		$this->assertSame('Petra Hansen', $rows[0]['by']);
		$this->assertSame('Petra Hansen', $rows[1]['by']);
		$this->assertSame('Jonas Hansen', $rows[2]['by']);
		$this->assertTrue($rows[2]['mine']);
	}
}
