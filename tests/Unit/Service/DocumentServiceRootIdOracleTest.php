<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit\Service;

use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

final class DocumentServiceRootIdOracleTest extends TestCase
{
	private IRootFolder&MockObject $rootFolder;

	private SettingsService&MockObject $settings;

	private DocumentService $service;

	protected function setUp(): void
	{
		$this->rootFolder = $this->createMock(IRootFolder::class);
		$this->settings = $this->createMock(SettingsService::class);
		$this->service = new DocumentService($this->rootFolder, $this->settings);
	}

	/** @return array<int, int> */
	public static function invalidIdsProvider(): array
	{
		return [[0], [-1], [-42]];
	}

	#[\PHPUnit\Framework\Attributes\DataProvider('invalidIdsProvider')]
	public function testRootIdIsFolderRejectsNonPositiveIds(int $id): void
	{
		$this->rootFolder->expects(self::never())->method('getById');

		self::assertFalse(
			$this->service->rootIdIsFolder($id),
			'non-positive ids must never reach the node lookup.',
		);
	}

	public function testRootIdIsFolderTrueWhenAnyNodeIsAFolder(): void
	{
		$folder = $this->createMock(Folder::class);
		$this->rootFolder->expects(self::once())
			->method('getById')
			->with(7)
			->willReturn([$this->createMock(File::class), $folder]);

		self::assertTrue($this->service->rootIdIsFolder(7));
	}

	public function testRootIdIsFolderFalseWhenOnlyFilesResolve(): void
	{
		$this->rootFolder->expects(self::once())
			->method('getById')
			->with(9)
			->willReturn([$this->createMock(File::class)]);

		self::assertFalse($this->service->rootIdIsFolder(9));
	}

	public function testRootIdIsFolderFalseWhenNothingResolves(): void
	{
		$this->rootFolder->expects(self::once())
			->method('getById')
			->with(404)
			->willReturn([]);

		self::assertFalse($this->service->rootIdIsFolder(404));
	}

	public function testRootIdIsFolderFalseWhenLookupThrows(): void
	{
		$this->rootFolder->expects(self::once())
			->method('getById')
			->with(13)
			->willThrowException(new \RuntimeException('storage gone'));

		self::assertFalse($this->service->rootIdIsFolder(13));
	}

	public function testRootIdIsFolderToleratesPlainNodeInterface(): void
	{
		// Some Nextcloud builds return generic Node implementations; a Node
		// that is not a Folder (and not a File) must still resolve to false.
		$plain = $this->createMock(Node::class);
		$this->rootFolder->expects(self::once())
			->method('getById')
			->with(21)
			->willReturn([$plain]);

		self::assertFalse($this->service->rootIdIsFolder(21));
	}
}
