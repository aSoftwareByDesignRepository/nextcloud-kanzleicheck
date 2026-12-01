<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\FormAnswerMapper;
use OCA\KanzleiCheck\Db\FormTemplate;
use OCA\KanzleiCheck\Db\FormTemplateMapper;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Db\PortalFormMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Service\FormService;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;

/**
 * Template edit/delete guards: the name is always editable, the field
 * schema freezes the moment a sent form references the template
 * (answers + CSV exports bind the original keys), and delete is refused
 * while in use — uniform 404 for unknown ids, 409 TEMPLATE_IN_USE for
 * schema changes / deletion on a referenced template.
 */
class FormTemplateActionsTest extends TestCase
{
	private FormTemplateMapper $tpls;
	private PortalFormMapper $forms;
	private FormService $svc;

	protected function setUp(): void
	{
		$this->tpls = $this->createMock(FormTemplateMapper::class);
		$this->forms = $this->createMock(PortalFormMapper::class);
		$this->svc = new FormService(
			$this->tpls,
			$this->forms,
			$this->createMock(FormAnswerMapper::class),
			$this->createMock(OrgMapper::class),
			$this->createMock(IDBConnection::class),
		);
	}

	private const FIELDS = [['key' => 'firma', 'type' => 'short_text', 'label' => 'Firma', 'required' => true]];

	private function tpl(int $id, ?array $fields = null): FormTemplate
	{
		$t = new FormTemplate();
		$t->setId($id);
		$t->setName('Tpl ' . $id);
		$t->setFieldsJson(json_encode(FormService::validateFields($fields ?? self::FIELDS), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '[]');
		return $t;
	}

	public function testUpdateNameOnlyEditsNameAndSkipsFieldGuard(): void
	{
		$this->tpls->method('find')->with(5)->willReturn($this->tpl(5));
		$this->forms->expects($this->never())->method('countByTplId');
		$this->tpls->expects($this->once())->method('update')
			->with($this->callback(fn(FormTemplate $t) => $t->getName() === 'Renamed'));
		$this->svc->updateTemplate(5, 'Renamed', null);
	}

	public function testUpdateUnknownTemplateIs404(): void
	{
		$this->tpls->method('find')->with(99)->willReturn(null);
		$this->tpls->expects($this->never())->method('update');
		$this->expectException(NotFoundException::class);
		$this->svc->updateTemplate(99, 'x', null);
	}

	public function testUpdateRejectsEmptyName(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->tpls->expects($this->never())->method('update');
		$this->expectException(ValidationException::class);
		$this->svc->updateTemplate(5, '   ', null);
	}

	public function testUpdateRejectsOverlongName(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->tpls->expects($this->never())->method('update');
		try {
			$this->svc->updateTemplate(5, str_repeat('a', 191), null);
			$this->fail('expected VALIDATION_FAILED');
		} catch (ValidationException $e) {
			$this->assertSame('required', $e->getFields()['name'] ?? '');
		}
	}

	public function testUpdateAcceptsNameAtExactlyMaxLength(): void
	{
		// 190 chars is valid (boundary: > 190, not >=) — and mb_strlen counts
		// multibyte characters, not bytes (190 umlauts stay valid).
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->tpls->expects($this->exactly(2))->method('update');
		$this->svc->updateTemplate(5, str_repeat('a', 190), null);
		$this->svc->updateTemplate(5, str_repeat('ü', 190), null);
	}

	public function testUpdateFieldsJsonKeepsUnicodeUnescaped(): void
	{
		// JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES — template labels
		// are user-facing prose; escaping umlauts would corrupt the compare
		// against human-authored JSON and degrade readability in the DB.
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->forms->method('countByTplId')->willReturn(0);
		$this->tpls->expects($this->once())->method('update')
			->with($this->callback(fn(FormTemplate $t) => str_contains((string)$t->getFieldsJson(), 'Größe')
				&& !str_contains((string)$t->getFieldsJson(), 'u00')));
		$this->svc->updateTemplate(5, 'Tpl 5', [['key' => 'groesse', 'type' => 'short_text', 'label' => 'Größe']]);
	}

	public function testUpdateFieldsOnUnusedTemplateAllowed(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->forms->method('countByTplId')->with(5)->willReturn(0);
		$this->tpls->expects($this->once())->method('update')
			->with($this->callback(fn(FormTemplate $t) => str_contains((string)$t->getFieldsJson(), 'neu')));
		$this->svc->updateTemplate(5, 'Tpl 5', [['key' => 'neu', 'type' => 'short_text', 'label' => 'Neu']]);
	}

	public function testUpdateFieldsOnUsedTemplateConflicts(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->forms->method('countByTplId')->with(5)->willReturn(1);
		$this->tpls->expects($this->never())->method('update');
		try {
			$this->svc->updateTemplate(5, 'Tpl 5', [['key' => 'neu', 'type' => 'short_text', 'label' => 'Neu']]);
			$this->fail('expected TEMPLATE_IN_USE');
		} catch (ApiException $e) {
			$this->assertSame(409, $e->getStatus());
			$this->assertSame('TEMPLATE_IN_USE', $e->getErrorCode());
		}
	}

	public function testUpdateIdenticalFieldsOnUsedTemplateIsNoOp(): void
	{
		// Same schema re-sent (edit dialog round-trip) — must stay allowed,
		// otherwise every name edit on a used template would 409.
		$this->tpls->method('find')->willReturn($this->tpl(5, self::FIELDS));
		$this->forms->method('countByTplId')->willReturn(7);
		$this->tpls->expects($this->once())->method('update');
		$this->svc->updateTemplate(5, 'Renamed', self::FIELDS);
	}

	public function testUpdateInvalidFieldsRejectedBeforeGuard(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->forms->expects($this->never())->method('countByTplId');
		$this->tpls->expects($this->never())->method('update');
		$this->expectException(ValidationException::class);
		$this->svc->updateTemplate(5, 'x', [['key' => 'a', 'type' => 'short_text', 'label' => 'a'], ['key' => 'a', 'type' => 'short_text', 'label' => 'b']]);
	}

	public function testDeleteUnknownTemplateIs404(): void
	{
		$this->tpls->method('find')->with(99)->willReturn(null);
		$this->tpls->expects($this->never())->method('delete');
		$this->expectException(NotFoundException::class);
		$this->svc->deleteTemplate(99);
	}

	public function testDeleteUnusedTemplateDeletes(): void
	{
		$tpl = $this->tpl(5);
		$this->tpls->method('find')->willReturn($tpl);
		$this->forms->method('countByTplId')->with(5)->willReturn(0);
		$this->tpls->expects($this->once())->method('delete')->with($tpl);
		$this->svc->deleteTemplate(5);
	}

	public function testDeleteUsedTemplateConflicts(): void
	{
		$this->tpls->method('find')->willReturn($this->tpl(5));
		$this->forms->method('countByTplId')->with(5)->willReturn(3);
		$this->tpls->expects($this->never())->method('delete');
		try {
			$this->svc->deleteTemplate(5);
			$this->fail('expected TEMPLATE_IN_USE');
		} catch (ApiException $e) {
			$this->assertSame(409, $e->getStatus());
			$this->assertSame('TEMPLATE_IN_USE', $e->getErrorCode());
		}
	}
}
