<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Db\ConversationMapper;
use OCA\KanzleiCheck\Db\IdentityMapper;
use OCA\KanzleiCheck\Db\MessageMapper;
use OCA\KanzleiCheck\Db\ReadMarkerMapper;
use OCA\KanzleiCheck\Db\UploadLinkMapper;
use OCA\KanzleiCheck\Service\ActorResolver;
use OCA\KanzleiCheck\Service\ChatService;
use OCP\IDBConnection;
use OCP\IUser;
use OCP\IUserManager;
use OCP\L10N\IFactory as IL10NFactory;
use PHPUnit\Framework\TestCase;

/**
 * "Gelesen" is the other side's cursor. A portal viewer sees the furthest
 * staff read. A staff viewer sees the furthest portal read. A deleted
 * staff account must not surface as a uid.
 */
final class ChatCounterpartReadTest extends TestCase
{
	public function testOfficeActorIsAColonFreeAccount(): void
	{
		$this->assertTrue(ActorResolver::isOfficeActor('alice'));
		$this->assertFalse(ActorResolver::isOfficeActor(''));
		$this->assertFalse(ActorResolver::isOfficeActor('portal:1'));
		$this->assertFalse(ActorResolver::isOfficeActor('system:job'));
		$this->assertFalse(ActorResolver::isOfficeActor('ulink:2'));
		$this->assertFalse(ActorResolver::isOfficeActor('intake:x'));
	}

	public function testPortalViewerReadsTheStaffCursor(): void
	{
		$reads = $this->createMock(ReadMarkerMapper::class);
		$reads->expects($this->once())->method('maxRead')->with(8, true)->willReturn(12);
		$svc = new ChatService(
			$this->createMock(ConversationMapper::class),
			$this->createMock(MessageMapper::class),
			$reads,
			$this->createMock(IDBConnection::class),
		);
		$this->assertSame(12, $svc->counterpartRead(8, 'portal:4'));
	}

	public function testStaffViewerReadsThePortalCursor(): void
	{
		$reads = $this->createMock(ReadMarkerMapper::class);
		$reads->expects($this->once())->method('maxRead')->with(8, false)->willReturn(3);
		$svc = new ChatService(
			$this->createMock(ConversationMapper::class),
			$this->createMock(MessageMapper::class),
			$reads,
			$this->createMock(IDBConnection::class),
		);
		$this->assertSame(3, $svc->counterpartRead(8, 'ada'));
	}

	public function testOtherActorsHaveNoCounterpart(): void
	{
		$reads = $this->createMock(ReadMarkerMapper::class);
		$reads->expects($this->never())->method('maxRead');
		$svc = new ChatService(
			$this->createMock(ConversationMapper::class),
			$this->createMock(MessageMapper::class),
			$reads,
			$this->createMock(IDBConnection::class),
		);
		$this->assertSame(0, $svc->counterpartRead(8, 'system:job'));
		$this->assertSame(0, $svc->counterpartRead(8, ''));
		$this->assertSame(0, $svc->counterpartRead(8, 'ulink:2'));
		$this->assertSame(0, $svc->counterpartRead(8, 'intake:x'));
	}

	public function testPublicNameDropsAStaffUid(): void
	{
		$ada = $this->createMock(IUser::class);
		$ada->method('getDisplayName')->willReturn('Ada');
		$users = $this->createMock(IUserManager::class);
		$users->method('get')->willReturnCallback(static fn (string $uid) => $uid === 'ada' ? $ada : null);
		$resolver = new ActorResolver(
			$users,
			$this->createMock(IdentityMapper::class),
			$this->createMock(UploadLinkMapper::class),
			$this->createMock(IL10NFactory::class),
		);
		$this->assertSame('Ada', $resolver->publicName('ada', 'staff'));
		$this->assertSame('', $resolver->publicName('ghost', 'staff'));
		$this->assertSame('ghost', $resolver->publicName('ghost', 'client'));
	}
}
