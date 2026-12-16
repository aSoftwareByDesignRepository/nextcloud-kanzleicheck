<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\Conversation;
use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\Message;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\ReadMarkerMapper;
use OCA\KanzleiCheck\Exception\NotFoundException;
use OCA\KanzleiCheck\Service\ChatService;
use OCP\IDBConnection;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

/**
 * UX-01/05 pin + ?around: pin is idempotent (state-flag write only when it
 * actually flips), the pin writer enforces conversation confinement, and
 * around/search never leak existence across orgs. The serialized DTO must
 * never carry pinned_by (staff UID is audit-only — no disclosure to
 * portal/companion clients).
 */
final class ChatServicePinAroundTest extends TestCase
{
	private function conv(int $id, int $orgId): Conversation
	{
		$c = new Conversation();
		$c->setId($id);
		$c->setOrgId($orgId);
		return $c;
	}

	private function msg(int $id, int $convId, bool $pinned = false): Message
	{
		$m = new Message();
		$m->setId($id);
		$m->setConvId($convId);
		$m->setAuthor('alice');
		$m->setAuthorKind('staff');
		$m->setBody('hello');
		$m->setCreatedAt(new \DateTimeImmutable('2026-12-17T10:00:00+00:00'));
		if ($pinned) {
			$m->setPinnedAt(new \DateTimeImmutable('2026-12-17T11:00:00+00:00'));
			$m->setPinnedBy('alice');
		}
		return $m;
	}

	private function svc(ConversationMapper&MockObject $convs, MessageMapper&MockObject $messages): ChatService
	{
		return new ChatService($convs, $messages, $this->createMock(ReadMarkerMapper::class), $this->createMock(IDBConnection::class));
	}

	public function testPinWritesOnceWhenFlagFlips(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->with(5)->willReturn($this->conv(9, 5));
		$messages = $this->createMock(MessageMapper::class);
		$messages->method('find')->with(41)->willReturn($this->msg(41, 9));
		$messages->expects($this->once())->method('setPinned')->with(41, true, 'alice');
		$m = $this->svc($convs, $messages)->setPinned(5, 41, true, 'alice');
		$this->assertNotNull($m->getPinnedAt());
		$this->assertSame('alice', $m->getPinnedBy());
	}

	public function testPinAlreadyPinnedIsIdempotentNoWrite(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->willReturn($this->conv(9, 5));
		$messages = $this->createMock(MessageMapper::class);
		$messages->method('find')->willReturn($this->msg(41, 9, true));
		$messages->expects($this->never())->method('setPinned');
		$this->svc($convs, $messages)->setPinned(5, 41, true, 'alice');
	}

	public function testUnpinAlreadyUnpinnedIsIdempotentNoWrite(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->willReturn($this->conv(9, 5));
		$messages = $this->createMock(MessageMapper::class);
		$messages->method('find')->willReturn($this->msg(41, 9));
		$messages->expects($this->never())->method('setPinned');
		$this->svc($convs, $messages)->setPinned(5, 41, false, 'alice');
	}

	public function testPinForeignConversationIsUniform404(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->willReturn($this->conv(9, 5));
		$messages = $this->createMock(MessageMapper::class);
		// message lives in a different conversation — probing it from org 5 must 404
		$messages->method('find')->willReturn($this->msg(41, 77));
		$messages->expects($this->never())->method('setPinned');
		$this->expectException(NotFoundException::class);
		$this->svc($convs, $messages)->setPinned(5, 41, true, 'alice');
	}

	public function testPinWithoutConversationIs404(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->willReturn(null);
		$messages = $this->createMock(MessageMapper::class);
		$messages->expects($this->never())->method('setPinned');
		$this->expectException(NotFoundException::class);
		$this->svc($convs, $messages)->setPinned(5, 41, true, 'alice');
	}

	public function testAroundReturnsWindowFromMapper(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->with(5)->willReturn($this->conv(9, 5));
		$messages = $this->createMock(MessageMapper::class);
		$messages->expects($this->once())->method('listAround')->with(9, 41, 25)
			->willReturn(['messages' => [$this->msg(40, 9), $this->msg(41, 9)], 'anchor' => 41]);
		$win = $this->svc($convs, $messages)->listAround(5, 41);
		$this->assertCount(2, $win['messages']);
		$this->assertSame(41, $win['anchor']);
	}

	public function testAroundEmptyWindowIsUniform404(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->willReturn($this->conv(9, 5));
		$messages = $this->createMock(MessageMapper::class);
		$messages->method('listAround')->willReturn(['messages' => [], 'anchor' => 0]);
		$this->expectException(NotFoundException::class);
		$this->svc($convs, $messages)->listAround(5, 41);
	}

	public function testAroundWithoutConversationIs404(): void
	{
		$convs = $this->createMock(ConversationMapper::class);
		$convs->method('findByOrg')->willReturn(null);
		$this->expectException(NotFoundException::class);
		$this->svc($convs, $this->createMock(MessageMapper::class))->listAround(5, 41);
	}

	public function testDtoExposesPinnedFlagButNeverPinnedBy(): void
	{
		$messages = $this->createMock(MessageMapper::class);
		$svc = $this->svc($this->createMock(ConversationMapper::class), $messages);
		$plain = $svc->messageDto($this->msg(41, 9));
		$this->assertFalse($plain['pinned']);
		$this->assertArrayNotHasKey('pinned_by', $plain);
		$this->assertArrayNotHasKey('pinnedBy', $plain);
		$this->assertArrayNotHasKey('attach', $plain); // text-only messages carry no attach block

		$pinned = $svc->messageDto($this->msg(41, 9, true));
		$this->assertTrue($pinned['pinned']);
		$this->assertArrayNotHasKey('pinned_by', $pinned);
		$this->assertArrayNotHasKey('pinnedBy', $pinned);
	}
}
