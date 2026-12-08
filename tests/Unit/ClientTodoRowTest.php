<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\DocRequest;
use OCA\KanzleiCheck\Db\DocRequestMapper;
use OCA\KanzleiCheck\Db\ReqFileMapper;
use OCA\KanzleiCheck\Db\ReqItem;
use OCA\KanzleiCheck\Db\ReqItemMapper;
use OCA\KanzleiCheck\Db\ReqRemindMapper;
use OCA\KanzleiCheck\Db\UploadMapper;
use OCA\KanzleiCheck\Exception\ApiException;
use OCA\KanzleiCheck\Portal\ClientTodoRow;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\RequestService;
use OCP\IDBConnection;
use PHPUnit\Framework\TestCase;

/**
 * Confirm only is a confirmation, not a way to skip a file.
 * The web portal used to offer it on every request and the server answered
 * Not found, because an upload item is not a confirmation.
 */
class ClientTodoRowTest extends TestCase {
	public function testRequestRowCarriesTheItemKindTheButtonNeeds(): void {
		$item = $this->item('upload', 'Inventurliste', 'Scan of the list');
		$item->setFormId(4);
		$item->setState('rejected');
		$item->setRejectReason('Bitte erneut');
		$request = new DocRequest();
		$request->setId(5);
		$request->setDeadline(new \DateTimeImmutable('2026-12-31'));
		self::assertSame([
			'kind' => 'request',
			'id' => 5,
			'itemId' => 6,
			'title' => 'Inventurliste',
			'itemKind' => 'upload',
			'formId' => 4,
			'hint' => 'Scan of the list',
			'state' => 'rejected',
			'rejectReason' => 'Bitte erneut',
			'deadline' => '2026-12-31',
			'overdue' => true,
		], ClientTodoRow::requestItem($request, $item, true));

		$open = new DocRequest();
		$open->setId(5);
		$confirm = ClientTodoRow::requestItem($open, $this->item('confirm', 'Keine Entgeltänderungen', ''), false);
		self::assertSame('confirm', $confirm['itemKind']);
		self::assertNull($confirm['hint']);
		self::assertNull($confirm['deadline']);
		self::assertFalse($confirm['overdue']);
	}

	public function testConfirmingAnUploadExplainsThatAFileIsRequired(): void {
		$item = $this->item('upload');
		try {
			ClientTodoRow::assertConfirmable($item);
			self::fail('an upload item must not confirm');
		} catch (ApiException $e) {
			self::assertSame(409, $e->getStatus());
			self::assertSame('NOT_A_CONFIRMATION', $e->getErrorCode());
			self::assertSame(ClientTodoRow::NOT_A_CONFIRMATION, $e->getMessage());
		}
	}

	public function testConfirmingAConfirmItemIsAllowed(): void {
		$item = $this->item('confirm');
		ClientTodoRow::assertConfirmable($item);
		self::assertSame('confirm', $item->getKind());
		self::assertSame('open', $item->getState());
	}

	public function testServiceRejectsAnUploadWithoutSavingIt(): void {
		$items = $this->createMock(ReqItemMapper::class);
		$items->method('find')->willReturn($this->item('upload'));
		$items->expects(self::never())->method('update');
		$svc = $this->service($items);
		try {
			$svc->confirmItem('portal:1', 5, 6);
			self::fail('an upload item must not confirm');
		} catch (ApiException $e) {
			self::assertSame('NOT_A_CONFIRMATION', $e->getErrorCode());
			self::assertStringContainsString('needs a file', $e->getMessage());
		}
	}

	public function testServiceMarksAConfirmationDelivered(): void {
		$item = $this->item('confirm');
		$items = $this->createMock(ReqItemMapper::class);
		$items->method('find')->willReturn($item);
		$items->expects(self::once())->method('update')->with(self::callback(
			static fn (ReqItem $saved): bool => $saved->getState() === 'delivered' && $saved->getDeliveredBy() === 'portal:1'
		));
		$saved = $this->service($items)->confirmItem('portal:1', 5, 6);
		self::assertSame('delivered', $saved->getState());
	}

	private function service(ReqItemMapper $items): RequestService {
		$requests = $this->createMock(DocRequestMapper::class);
		$request = new DocRequest();
		$request->setId(5);
		$request->setState('open');
		$requests->method('find')->willReturn($request);
		return new RequestService(
			$requests,
			$items,
			$this->createMock(ReqRemindMapper::class),
			$this->createMock(AuditService::class),
			$this->createMock(IDBConnection::class),
			$this->createMock(UploadMapper::class),
			$this->createMock(ReqFileMapper::class),
		);
	}

	private function item(string $kind, string $label = 'Item', string $hint = ''): ReqItem {
		$item = new ReqItem();
		$item->setId(6);
		$item->setReqId(5);
		$item->setKind($kind);
		$item->setLabel($label);
		$item->setHint($hint);
		$item->setState('open');
		return $item;
	}
}
