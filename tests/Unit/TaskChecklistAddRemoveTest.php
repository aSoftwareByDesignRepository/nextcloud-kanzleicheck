<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\TaskCheck;
use OCA\KanzleiCheck\Db\TaskCheckMapper;
use OCA\KanzleiCheck\Db\TaskMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Exception\ValidationException;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\TaskChecklistService;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

/**
 * UX-09 ad-hoc checklist add/remove: 50-item cap, 500-char text cap, empty
 * text rejected, removal is confined to the owning task (uniform 404), and
 * both mutations leave an audit trail.
 */
final class TaskChecklistAddRemoveTest extends TestCase
{
	private function check(int $id, int $pos, string $text = 'x'): TaskCheck
	{
		$c = new TaskCheck();
		$c->setId($id);
		$c->setTaskId(7);
		$c->setPos($pos);
		$c->setText($text);
		$c->setDone(false);
		return $c;
	}

	private function svc(TaskCheckMapper&MockObject $checks, AuditService&MockObject $audit): TaskChecklistService
	{
		return new TaskChecklistService($checks, $this->createMock(TaskMapper::class), $audit);
	}

	public function testAddAppendsAfterHighestPos(): void
	{
		$checks = $this->createMock(TaskCheckMapper::class);
		$checks->method('findByTask')->with(7)->willReturn([$this->check(1, 0), $this->check(2, 4)]);
		$checks->expects($this->once())->method('insert')
			->with($this->callback(static fn(TaskCheck $c): bool => $c->getPos() === 5 && $c->getTaskId() === 7 && $c->getText() === 'new'));
		$audit = $this->createMock(AuditService::class);
		$audit->expects($this->once())->method('log')->with('alice', 'task.check.add', 'task', 7);
		$this->svc($checks, $audit)->addItem('alice', 7, '  new  ');
	}

	public function testAddRejectsEmptyText(): void
	{
		$checks = $this->createMock(TaskCheckMapper::class);
		$checks->method('findByTask')->willReturn([]);
		$checks->expects($this->never())->method('insert');
		$this->expectException(ValidationException::class);
		$this->svc($checks, $this->createMock(AuditService::class))->addItem('alice', 7, '   ');
	}

	public function testAddTruncatesAtTextCap(): void
	{
		$checks = $this->createMock(TaskCheckMapper::class);
		$checks->method('findByTask')->willReturn([]);
		$checks->expects($this->once())->method('insert')
			->with($this->callback(static fn(TaskCheck $c): bool => mb_strlen((string)$c->getText()) === TaskChecklistService::MAX_TEXT));
		$this->svc($checks, $this->createMock(AuditService::class))->addItem('alice', 7, str_repeat('a', TaskChecklistService::MAX_TEXT + 50));
	}

	public function testAddRejectsAtItemCap(): void
	{
		$existing = [];
		for ($i = 0; $i < TaskChecklistService::MAX_ITEMS; $i++) {
			$existing[] = $this->check($i + 1, $i);
		}
		$checks = $this->createMock(TaskCheckMapper::class);
		$checks->method('findByTask')->willReturn($existing);
		$checks->expects($this->never())->method('insert');
		$this->expectException(ValidationException::class);
		$this->svc($checks, $this->createMock(AuditService::class))->addItem('alice', 7, 'one too many');
	}

	public function testRemoveByIdDeletesAndAudits(): void
	{
		$item = $this->check(11, 0, 'to go');
		$checks = $this->createMock(TaskCheckMapper::class);
		$checks->method('findByTask')->with(7)->willReturn([$item, $this->check(12, 1)]);
		$checks->expects($this->once())->method('delete')->with($item);
		$audit = $this->createMock(AuditService::class);
		$audit->expects($this->once())->method('log')->with('alice', 'task.check.remove', 'task', 7);
		$this->svc($checks, $audit)->removeItem('alice', 7, 11);
	}

	public function testRemoveUnknownItemIsUniform404(): void
	{
		$checks = $this->createMock(TaskCheckMapper::class);
		$checks->method('findByTask')->willReturn([$this->check(11, 0)]);
		$checks->expects($this->never())->method('delete');
		$this->expectException(NotFoundException::class);
		$this->svc($checks, $this->createMock(AuditService::class))->removeItem('alice', 7, 999);
	}
}
