<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\FormAnswerMapper;
use OCA\KanzleiCheck\Db\FormTemplate;
use OCA\KanzleiCheck\Db\FormTemplateMapper;
use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\PortalForm;
use OCA\KanzleiCheck\Db\PortalFormMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Service\FormService;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;

/**
 * sendForm idempotency: the dedupe key is (org_id, tpl_id, state='open')
 * under the org row lock — a resend while open returns the existing form
 * instead of duplicating, and a request-bound resend re-links an unbound
 * open form without stealing another request's binding.
 */
class FormSendIdempotencyTest extends TestCase
{
	private FormTemplateMapper $tpls;
	private PortalFormMapper $forms;
	private FormAnswerMapper $answers;
	private OrgMapper $orgs;
	private IDBConnection $db;
	private FormService $svc;

	protected function setUp(): void
	{
		$this->tpls = $this->createMock(FormTemplateMapper::class);
		$this->forms = $this->createMock(PortalFormMapper::class);
		$this->answers = $this->createMock(FormAnswerMapper::class);
		$this->orgs = $this->createMock(OrgMapper::class);
		$this->db = $this->createMock(IDBConnection::class);
		$this->svc = new FormService($this->tpls, $this->forms, $this->answers, $this->orgs, $this->db);
	}

	private function tpl(int $id): FormTemplate
	{
		$t = new FormTemplate();
		$t->setId($id);
		$t->setName('Tpl ' . $id);
		return $t;
	}

	private function org(int $id): Org
	{
		$o = new Org();
		$o->setId($id);
		$o->setName('Org');
		return $o;
	}

	private function form(int $id, int $orgId, int $tplId, ?int $reqItemId, string $state = 'open'): PortalForm
	{
		$f = new PortalForm();
		$f->setId($id);
		$f->setOrgId($orgId);
		$f->setTplId($tplId);
		$f->setReqItemId($reqItemId);
		$f->setState($state);
		return $f;
	}

	public function testNewSendCreatesFormAndReturnsCreated(): void
	{
		$this->tpls->method('find')->with(7)->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->with(3)->willReturn($this->org(3));
		$this->forms->method('findOpen')->with(3, 7)->willReturn(null);
		$this->db->expects($this->once())->method('beginTransaction');
		$this->db->expects($this->once())->method('commit');
		$this->db->expects($this->never())->method('rollBack');
		$this->forms->expects($this->once())->method('insert')
			->with($this->callback(fn(PortalForm $f) => $f->getOrgId() === 3 && $f->getTplId() === 7
				&& $f->getState() === 'open' && $f->getReqItemId() === null))
			->willReturnCallback(fn(PortalForm $f) => $f);
		$this->forms->expects($this->never())->method('update');

		$res = $this->svc->instantiate(3, 7, null);
		$this->assertTrue($res['created']);
		$this->assertSame(3, $res['form']->getOrgId());
	}

	public function testResendWhileOpenReturnsExistingWithoutInsertOrUpdate(): void
	{
		$existing = $this->form(42, 3, 7, 9);
		$this->tpls->method('find')->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->willReturn($this->org(3));
		$this->forms->method('findOpen')->with(3, 7)->willReturn($existing);
		$this->forms->expects($this->never())->method('insert');
		// existing is bound to req item 9 — a resend with another reqItemId must
		// not steal the binding
		$this->forms->expects($this->never())->method('update');
		$this->db->expects($this->once())->method('commit');

		$res = $this->svc->instantiate(3, 7, 11);
		$this->assertFalse($res['created']);
		$this->assertSame(42, $res['form']->getId());
		$this->assertSame(9, $res['form']->getReqItemId());
	}

	public function testRequestBoundResendRelinksUnboundOpenForm(): void
	{
		$existing = $this->form(42, 3, 7, null);
		$this->tpls->method('find')->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->willReturn($this->org(3));
		$this->forms->method('findOpen')->willReturn($existing);
		$this->forms->expects($this->never())->method('insert');
		$this->forms->expects($this->once())->method('update')
			->with($this->callback(fn(PortalForm $f) => $f->getId() === 42 && $f->getReqItemId() === 5));

		$res = $this->svc->instantiate(3, 7, 5);
		$this->assertFalse($res['created']);
		$this->assertSame(42, $res['form']->getId());
	}

	public function testSubmittedFormDoesNotDedupeResendCreatesNewRound(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->willReturn($this->org(3));
		$this->forms->method('findOpen')->willReturn(null); // submitted → no open match
		$this->forms->expects($this->once())->method('insert')
			->willReturnCallback(fn(PortalForm $f) => $f);

		$res = $this->svc->instantiate(3, 7, null);
		$this->assertTrue($res['created']);
	}

	public function testRequestBoundCreateStampsReqItemAndCreatedAt(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->willReturn($this->org(3));
		$this->forms->method('findOpen')->willReturn(null);
		$this->forms->expects($this->once())->method('insert')
			->with($this->callback(fn(PortalForm $f) => $f->getReqItemId() === 9
				&& $f->getCreatedAt() instanceof \DateTimeImmutable
				&& $f->getState() === 'open'))
			->willReturnCallback(fn(PortalForm $f) => $f);

		$res = $this->svc->instantiate(3, 7, 9);
		$this->assertTrue($res['created']);
		$this->assertSame(9, $res['form']->getReqItemId());
	}

	public function testMissingTemplateRejectedBeforeAnyLockOrTxn(): void
	{
		$this->tpls->method('find')->willReturn(null);
		$this->db->expects($this->never())->method('beginTransaction');
		$this->orgs->expects($this->never())->method('findForUpdate');
		$this->expectException(NotFoundException::class);
		$this->svc->instantiate(3, 99, null);
	}

	public function testOrgVanishingUnderLockRollsBack(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->willReturn(null); // deleted mid-flight
		$this->db->expects($this->once())->method('beginTransaction');
		$this->db->expects($this->once())->method('rollBack');
		$this->db->expects($this->never())->method('commit');
		$this->forms->expects($this->never())->method('insert');
		$this->expectException(NotFoundException::class);
		$this->svc->instantiate(3, 7, null);
	}

	public function testInsertFailureRollsBackAndRethrows(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(7));
		$this->orgs->method('findForUpdate')->willReturn($this->org(3));
		$this->forms->method('findOpen')->willReturn(null);
		$fail = new \RuntimeException('db gone');
		$this->forms->method('insert')->willThrowException($fail);
		$this->db->expects($this->once())->method('rollBack');
		$this->db->expects($this->never())->method('commit');
		try {
			$this->svc->instantiate(3, 7, null);
			$this->fail('expected RuntimeException');
		} catch (\RuntimeException $e) {
			$this->assertSame($fail, $e);
		}
	}

	public function testTemplateNamesBatchesAndKeysById(): void
	{
		$a = $this->tpl(7);
		$b = $this->tpl(8);
		$this->tpls->method('findByIds')->with([7, 8, 7])->willReturn([7 => $a, 8 => $b]);
		$this->assertSame([7 => 'Tpl 7', 8 => 'Tpl 8'], $this->svc->templateNames([7, 8, 7]));
	}

	public function testTemplateNamesEmptyInputReturnsEmpty(): void
	{
		$this->tpls->expects($this->once())->method('findByIds')->with([])->willReturn([]);
		$this->assertSame([], $this->svc->templateNames([]));
	}
}
