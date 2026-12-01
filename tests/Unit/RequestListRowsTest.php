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
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\RequestService;
use OCP\IDBConnection;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

/**
 * RequestService::listRows — the staff list payload: request rows with
 * embedded items + file ids, batch-loaded (one IN query each for items and
 * files). The tests pin the batch contract so a regression back to per-row
 * queries (N+1) fails, plus serialization and edge cases.
 */
class RequestListRowsTest extends TestCase
{
	private DocRequestMapper&MockObject $requests;
	private ReqItemMapper&MockObject $items;
	private ReqFileMapper&MockObject $files;
	private RequestService $svc;

	protected function setUp(): void
	{
		$this->requests = $this->createMock(DocRequestMapper::class);
		$this->items = $this->createMock(ReqItemMapper::class);
		$this->files = $this->createMock(ReqFileMapper::class);
		$this->svc = new RequestService(
			$this->requests,
			$this->items,
			$this->createMock(ReqRemindMapper::class),
			$this->createMock(AuditService::class),
			$this->createMock(IDBConnection::class),
			$this->createMock(UploadMapper::class),
			$this->files,
		);
	}

	private function req(int $id, int $orgId, array $over = []): DocRequest
	{
		$r = new DocRequest();
		$r->setId($id);
		$r->setOrgId($orgId);
		$r->setTitle($over['title'] ?? 'Request '.$id);
		$r->setState($over['state'] ?? 'open');
		$r->setDeadline($over['deadline'] ?? null);
		return $r;
	}

	private function item(int $id, int $reqId, array $over = []): ReqItem
	{
		$i = new ReqItem();
		$i->setId($id);
		$i->setReqId($reqId);
		$i->setPosition($over['position'] ?? 0);
		$i->setLabel($over['label'] ?? 'Item '.$id);
		$i->setHint($over['hint'] ?? null);
		$i->setKind($over['kind'] ?? 'upload');
		$i->setFormId($over['formId'] ?? null);
		$i->setState($over['state'] ?? 'open');
		$i->setRejectReason($over['rejectReason'] ?? null);
		$i->setDeliveredAt($over['deliveredAt'] ?? null);
		return $i;
	}

	public function testEmptyInputShortCircuits(): void
	{
		$this->items->expects($this->never())->method('findByReqs');
		$this->files->expects($this->never())->method('uploadIdsForItems');
		self::assertSame([], $this->svc->listRows([]));
	}

	public function testBatchLoadNotNPlus1(): void
	{
		$reqs = [$this->req(1, 7), $this->req(2, 7), $this->req(3, 8)];
		// Exactly one IN query for all items, one for all file ids — the
		// old per-request pattern would call findByReq thrice and
		// uploadIdsForItem per item; both mocks reject any such call.
		$this->items->expects($this->once())->method('findByReqs')
			->with([1, 2, 3])->willReturn([2 => [$this->item(20, 2, ['state' => 'accepted'])]]);
		$this->items->expects($this->never())->method('findByReq');
		$this->files->expects($this->once())->method('uploadIdsForItems')
			->with([20])->willReturn([20 => [5, 9]]);
		$this->files->expects($this->never())->method('uploadIdsForItem');

		$rows = $this->svc->listRows($reqs);
		self::assertCount(3, $rows);
		self::assertSame([1, 2, 3], array_column($rows, 'id'));
	}

	public function testRowSerializationAndCounts(): void
	{
		$dl = new \DateTimeImmutable('2020-01-15');
		$reqs = [$this->req(9, 4, ['title' => 'Belege Q3', 'state' => 'open', 'deadline' => $dl])];
		$delivered = new \DateTimeImmutable('2020-02-01 10:30:00');
		$this->items->method('findByReqs')->willReturn([9 => [
			$this->item(1, 9, ['label' => 'Kontoauszüge', 'hint' => 'per Post ok', 'state' => 'accepted']),
			$this->item(2, 9, ['label' => 'Lohnabrechnung', 'kind' => 'form', 'formId' => 12, 'state' => 'delivered', 'deliveredAt' => $delivered]),
			$this->item(3, 9, ['label' => 'Vollmacht', 'state' => 'rejected', 'rejectReason' => 'falsche Version']),
			$this->item(4, 9, ['label' => 'Nachweis', 'state' => 'open']),
		]]);
		$this->files->method('uploadIdsForItems')->with([1, 2, 3, 4])->willReturn([2 => [77]]);

		$rows = $this->svc->listRows($reqs);
		self::assertCount(1, $rows);
		$row = $rows[0];
		self::assertSame(9, $row['id']);
		self::assertSame(4, $row['orgId']);
		self::assertSame('Belege Q3', $row['title']);
		self::assertSame('open', $row['state']);
		self::assertSame('2020-01-15', $row['deadline']);
		self::assertTrue($row['overdue']); // open + past deadline
		self::assertSame(4, $row['items']['total']);
		self::assertSame(1, $row['items']['accepted']); // only 'accepted' counts
		$items = $row['items']['list'];
		self::assertCount(4, $items);
		self::assertSame([1, 2, 3, 4], array_column($items, 'id')); // review actions key off item id
		self::assertSame('Kontoauszüge', $items[0]['label']);
		self::assertSame('per Post ok', $items[0]['hint']);
		self::assertSame('upload', $items[0]['kind']);
		self::assertSame('accepted', $items[0]['state']);
		self::assertSame([], $items[0]['files']); // no attachments → []
		self::assertSame('form', $items[1]['kind']);
		self::assertSame(12, $items[1]['formId']);
		self::assertSame($delivered->format('c'), $items[1]['deliveredAt']);
		self::assertSame([77], $items[1]['files']);
		self::assertSame('falsche Version', $items[2]['rejectReason']);
		self::assertNull($items[2]['deliveredAt']);
		self::assertNull($items[3]['hint']);
	}

	public function testClosedRequestIsNotOverdue(): void
	{
		// overdue() requires state==='open' — a closed request with a past
		// deadline must not flag, or the UI shows a false OVERDUE badge.
		$reqs = [$this->req(5, 1, ['state' => 'closed', 'deadline' => new \DateTimeImmutable('2000-01-01')])];
		$this->items->method('findByReqs')->willReturn([]);
		$this->files->method('uploadIdsForItems')->willReturn([]);
		$row = $this->svc->listRows($reqs)[0];
		self::assertFalse($row['overdue']);
		self::assertSame(0, $row['items']['total']);
		self::assertSame(0, $row['items']['accepted']);
		self::assertSame([], $row['items']['list']);
	}

	public function testNullDeadlineSerializesNull(): void
	{
		$reqs = [$this->req(6, 2)];
		$this->items->method('findByReqs')->willReturn([]);
		$this->files->method('uploadIdsForItems')->willReturn([]);
		$row = $this->svc->listRows($reqs)[0];
		self::assertNull($row['deadline']);
		self::assertFalse($row['overdue']); // no deadline → never overdue
	}

}
