<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Controller\StaffApiController;
use OCA\KanzleiCheck\Db\ApprovalMapper;
use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\DeviceMapper;
use OCA\KanzleiCheck\Db\Identity;
use OCA\KanzleiCheck\Db\IdentityMapper;
use OCA\KanzleiCheck\Db\IntakeHoldMapper;
use OCA\KanzleiCheck\Db\MemberMapper;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\PortalForm;
use OCA\KanzleiCheck\Db\PortalFormMapper;
use OCA\KanzleiCheck\Db\ReqTemplateMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Db\UploadLinkMapper;
use OCA\KanzleiCheck\Db\UploadMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Service\AccessDoorService;
use OCA\KanzleiCheck\Service\ActorResolver;
use OCA\KanzleiCheck\Service\ApprovalService;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\ChatService;
use OCA\KanzleiCheck\Service\DiagnosticsService;
use OCA\KanzleiCheck\Service\FormService;
use OCA\KanzleiCheck\Service\GdprService;
use OCA\KanzleiCheck\Service\IdentityService;
use OCA\KanzleiCheck\Service\ImportService;
use OCA\KanzleiCheck\Service\IntegrationService;
use OCA\KanzleiCheck\Service\IntakeHoldService;
use OCA\KanzleiCheck\Service\IntakeService;
use OCA\KanzleiCheck\Service\LicenseService;
use OCA\KanzleiCheck\Service\NotifyService;
use OCA\KanzleiCheck\Service\OrgService;
use OCA\KanzleiCheck\Service\PresetCatalog;
use OCA\KanzleiCheck\Service\RequestService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCA\KanzleiCheck\Service\TaskService;
use OCA\KanzleiCheck\Service\UploadLinkService;
use OCA\KanzleiCheck\Service\UploadService;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserManager;
use OCP\L10N\IFactory;
use PHPUnit\Framework\TestCase;

final class StaffFormAndMemberActionsTest extends TestCase
{
	private const DEPS = [
		'orgs' => OrgMapper::class,
		'orgService' => OrgService::class,
		'identities' => IdentityService::class,
		'identityMapper' => IdentityMapper::class,
		'members' => MemberMapper::class,
		'chat' => ChatService::class,
		'convs' => ConversationMapper::class,
		'messages' => MessageMapper::class,
		'tasks' => TaskService::class,
		'taskMapper' => TaskMapper::class,
		'requests' => RequestService::class,
		'tplMapper' => ReqTemplateMapper::class,
		'approvals' => ApprovalService::class,
		'approvalMapper' => ApprovalMapper::class,
		'uploadService' => UploadService::class,
		'uploads' => UploadMapper::class,
		'ulinks' => UploadLinkService::class,
		'ulinkMapper' => UploadLinkMapper::class,
		'intake' => IntakeService::class,
		'intakeHolds' => IntakeHoldMapper::class,
		'intakeHoldService' => IntakeHoldService::class,
		'formService' => FormService::class,
		'forms' => PortalFormMapper::class,
		'door' => AccessDoorService::class,
		'license' => LicenseService::class,
		'import' => ImportService::class,
		'integrations' => IntegrationService::class,
		'gdpr' => GdprService::class,
		'diagnostics' => DiagnosticsService::class,
		'notify' => NotifyService::class,
		'presets' => PresetCatalog::class,
		'settings' => SettingsService::class,
		'actors' => ActorResolver::class,
		'urls' => IURLGenerator::class,
		'userManager' => IUserManager::class,
		'groupManager' => IGroupManager::class,
		'l10nFactory' => IFactory::class,
		'audit' => AuditService::class,
	];

	private function controller(array $overrides = []): StaffApiController
	{
		$args = ['kanzleicheck', $overrides['request'] ?? $this->createMock(IRequest::class)];
		foreach (self::DEPS as $key => $class) {
			$args[] = $overrides[$key] ?? $this->createMock($class);
		}
		$c = new StaffApiController(...$args);
		$c->setStaffContext('staffer', true);
		return $c;
	}

	private function org(int $id): Org
	{
		$o = new Org();
		$o->setId($id);
		$o->setName('Org ' . $id);
		return $o;
	}

	private function form(int $id, int $orgId, string $state): PortalForm
	{
		$f = new PortalForm();
		$f->setId($id);
		$f->setOrgId($orgId);
		$f->setState($state);
		return $f;
	}

	public function testRemindOpenFormMailsClientAndReturnsTrue(): void
	{
		$forms = $this->createMock(PortalFormMapper::class);
		$forms->method('find')->with(9)->willReturn($this->form(9, 7, 'open'));
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->with(7)->willReturn($this->org(7));
		$notify = $this->createMock(NotifyService::class);
		$notify->expects($this->once())->method('clientMail')->with(7, 'form');
		$res = $this->controller(compact('forms', 'orgs', 'notify'))->remindForm(9);
		$this->assertTrue($res->getData()['data']['reminded']);
	}

	public function testRemindSubmittedFormIsConflictWithoutMail(): void
	{
		$forms = $this->createMock(PortalFormMapper::class);
		$forms->method('find')->willReturn($this->form(9, 7, 'submitted'));
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($this->org(7));
		$notify = $this->createMock(NotifyService::class);
		$notify->expects($this->never())->method('clientMail');
		try {
			$this->controller(compact('forms', 'orgs', 'notify'))->remindForm(9);
			$this->fail('expected FORM_NOT_OPEN');
		} catch (ApiException $e) {
			$this->assertSame(409, $e->getStatus());
			$this->assertSame('FORM_NOT_OPEN', $e->getErrorCode());
		}
	}

	public function testRemindUnknownFormIsUniform404(): void
	{
		$forms = $this->createMock(PortalFormMapper::class);
		$forms->method('find')->willReturn(null);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->expects($this->never())->method('find');
		$this->expectException(NotFoundException::class);
		$this->controller(compact('forms', 'orgs'))->remindForm(999);
	}

	public function testUpdateMemberNormalizesAndPersistsEmailAndName(): void
	{
		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(
			fn(string $key, $default = null) => ['email' => '  New@Example.COM ', 'displayName' => '  New Name  '][$key] ?? $default
		);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->with(3)->willReturn($this->org(3));
		$identities = $this->createMock(IdentityService::class);
		$identities->method('isMember')->with(5, 3)->willReturn(true);
		$identity = new Identity();
		$identity->setId(5);
		$identity->setStatus('active');
		$identity->setEmail('old@example.com');
		$identity->setDisplayName('Old Name');
		$identityMapper = $this->createMock(IdentityMapper::class);
		$identityMapper->method('find')->with(5)->willReturn($identity);
		$identityMapper->method('findByEmail')->with('new@example.com')->willReturn(null);
		$identityMapper->expects($this->once())->method('update')
			->with($this->callback(fn(Identity $i) => $i->getEmail() === 'new@example.com' && $i->getDisplayName() === 'New Name'));
		$audit = $this->createMock(AuditService::class);
		$audit->expects($this->once())->method('log')->with('staffer', 'identity.edit', 'identity', 5);
		$res = $this->controller(compact('request', 'orgs', 'identities', 'identityMapper', 'audit'))->updateMember(3, 5);
		$this->assertSame(['identityId' => 5, 'email' => 'new@example.com', 'displayName' => 'New Name'], $res->getData()['data']['member']);
	}

	public function testUpdateMemberRejectsInvalidEmail(): void
	{
		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(fn(string $key, $default = null) => $key === 'email' ? 'not-an-email' : $default);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($this->org(3));
		$identities = $this->createMock(IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$identity = new Identity();
		$identity->setId(5);
		$identity->setStatus('active');
		$identityMapper = $this->createMock(IdentityMapper::class);
		$identityMapper->method('find')->willReturn($identity);
		$identityMapper->expects($this->never())->method('update');
		try {
			$this->controller(compact('request', 'orgs', 'identities', 'identityMapper'))->updateMember(3, 5);
			$this->fail('expected VALIDATION_FAILED');
		} catch (ValidationException $e) {
			$this->assertSame('invalid', $e->getFields()['email'] ?? '');
		}
	}

	public function testUpdateMemberRejectsTakenEmail(): void
	{
		$request = $this->createMock(IRequest::class);
		$request->method('getParam')->willReturnCallback(fn(string $key, $default = null) => $key === 'email' ? 'taken@example.com' : $default);
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($this->org(3));
		$identities = $this->createMock(IdentityService::class);
		$identities->method('isMember')->willReturn(true);
		$identity = new Identity();
		$identity->setId(5);
		$identity->setStatus('active');
		$other = new Identity();
		$other->setId(6);
		$identityMapper = $this->createMock(IdentityMapper::class);
		$identityMapper->method('find')->willReturn($identity);
		$identityMapper->method('findByEmail')->willReturn($other);
		$identityMapper->expects($this->never())->method('update');
		try {
			$this->controller(compact('request', 'orgs', 'identities', 'identityMapper'))->updateMember(3, 5);
			$this->fail('expected VALIDATION_FAILED');
		} catch (ValidationException $e) {
			$this->assertSame('taken', $e->getFields()['email'] ?? '');
		}
	}

	public function testUpdateMemberNonMemberIsUniform404(): void
	{
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->method('find')->willReturn($this->org(3));
		$identities = $this->createMock(IdentityService::class);
		$identities->method('isMember')->willReturn(false);
		$identityMapper = $this->createMock(IdentityMapper::class);
		$identityMapper->expects($this->never())->method('find');
		$this->expectException(NotFoundException::class);
		$this->controller(compact('orgs', 'identities', 'identityMapper'))->updateMember(3, 5);
	}
}
