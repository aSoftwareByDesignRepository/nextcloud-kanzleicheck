<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

/**
 * userReadableFileIds — the user-scoped reachability gate for the client
 * summary's document links. Every failure mode must degrade to an empty set:
 * a missing flag means "no link", never a link into a share the user cannot
 * open.
 */
class DocumentServiceUserViewTest extends TestCase
{
	private IRootFolder&MockObject $root;
	private DocumentService $svc;

	protected function setUp(): void
	{
		$this->root = $this->createMock(IRootFolder::class);
		$this->svc = new DocumentService($this->root, $this->createMock(SettingsService::class));
	}

	private function file(int $id, int $perms): File&MockObject
	{
		$f = $this->createMock(File::class);
		$f->method('getId')->willReturn($id);
		$f->method('getPermissions')->willReturn($perms);
		return $f;
	}

	public function testUserFolderThrowDegradesToEmpty(): void
	{
		$dir = $this->createMock(Folder::class);
		$this->root->method('getUserFolder')->willThrowException(new \RuntimeException('no fs'));
		$this->assertSame([], $this->svc->userReadableFileIds($dir, 'staff-1'));
	}

	public function testUnresolvedDirYieldsEmpty(): void
	{
		$dir = $this->createMock(Folder::class);
		$dir->method('getId')->willReturn(42);
		$userFolder = $this->createMock(Folder::class);
		$userFolder->method('getById')->with(42)->willReturn([]); // share not mounted for this user
		$this->root->method('getUserFolder')->with('staff-1')->willReturn($userFolder);
		$this->assertSame([], $this->svc->userReadableFileIds($dir, 'staff-1'));
	}

	public function testNonFolderMountNodeYieldsEmpty(): void
	{
		$dir = $this->createMock(Folder::class);
		$dir->method('getId')->willReturn(42);
		$other = $this->createMock(File::class);
		$userFolder = $this->createMock(Folder::class);
		$userFolder->method('getById')->willReturn([$other]); // id resolved to a file, not the dir
		$this->root->method('getUserFolder')->willReturn($userFolder);
		$this->assertSame([], $this->svc->userReadableFileIds($dir, 'staff-1'));
	}

	public function testOnlyReadableFilesAreMapped(): void
	{
		$dir = $this->createMock(Folder::class);
		$dir->method('getId')->willReturn(42);
		$subDir = $this->createMock(Folder::class); // readable perms but not a File — must not be mapped
		$subDir->method('getId')->willReturn(9);
		$subDir->method('getPermissions')->willReturn(Constants::PERMISSION_READ);
		$userDir = $this->createMock(Folder::class);
		$userDir->method('getDirectoryListing')->willReturn([
			$this->file(7, Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE),
			$this->file(8, Constants::PERMISSION_CREATE),                       // create-only share: no read
			$this->file(10, Constants::PERMISSION_READ),                        // second readable file — keeps the full map
			$subDir,
		]);
		$userFolder = $this->createMock(Folder::class);
		$userFolder->method('getById')->willReturn([$userDir]);
		$this->root->method('getUserFolder')->willReturn($userFolder);
		$ids = $this->svc->userReadableFileIds($dir, 'staff-1');
		$this->assertSame([7 => true, 10 => true], $ids);
	}

	public function testListingThrowInsideLoopDegradesToEmpty(): void
	{
		$dir = $this->createMock(Folder::class);
		$dir->method('getId')->willReturn(42);
		$userDir = $this->createMock(Folder::class);
		$userDir->method('getDirectoryListing')->willThrowException(new \RuntimeException('storage gone'));
		$userFolder = $this->createMock(Folder::class);
		$userFolder->method('getById')->willReturn([$userDir]);
		$this->root->method('getUserFolder')->willReturn($userFolder);
		$this->assertSame([], $this->svc->userReadableFileIds($dir, 'staff-1'));
	}
}
