<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit;

use OCA\KanzleiCheck\BackgroundJob\FolderSkeletonJob;
use OCA\KanzleiCheck\Db\Org;
use OCA\KanzleiCheck\Db\OrgMapper;
use OCA\KanzleiCheck\Service\AuditService;
use OCA\KanzleiCheck\Service\DocumentService;
use OCA\KanzleiCheck\Service\SettingsService;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

class FolderSkeletonJobTest extends TestCase
{
	public function testDisabledJobDoesNotTouchFoldersOrHeartbeat(): void
	{
		$settings = $this->createMock(SettingsService::class);
		$settings->method('getBool')->with('docs_skeleton_rollover')->willReturn(false);
		$settings->expects($this->never())->method('set');
		$docs = $this->createMock(DocumentService::class);
		$docs->expects($this->never())->method('skeletonEnsure');
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->expects($this->never())->method('findAllOrdered');
		$this->runJob($settings, $docs, $orgs);
	}

	public function testEmptyTemplateDoesNotTouchFoldersOrHeartbeat(): void
	{
		$settings = $this->createMock(SettingsService::class);
		$settings->method('getBool')->willReturn(true);
		$settings->expects($this->never())->method('set');
		$docs = $this->createMock(DocumentService::class);
		$docs->method('hasAnyTemplate')->willReturn(false);
		$docs->expects($this->never())->method('skeletonEnsure');
		$orgs = $this->createMock(OrgMapper::class);
		$orgs->expects($this->never())->method('findAllOrdered');
		$this->runJob($settings, $docs, $orgs);
	}

	public function testActiveScopeSkipsUnboundAndInactiveClientsAndContinuesAfterFailure(): void
	{
		$settings = $this->createMock(SettingsService::class);
		$settings->method('getBool')->willReturn(true);
		$settings->method('get')->with('docs_skeleton_scope')->willReturn('active');
		$settings->expects($this->once())->method('set')->with('docs_skeleton_last_run', $this->callback(fn ($v) => ctype_digit($v)));
		$orgs = $this->createMock(OrgMapper::class);
		$items = [];
		foreach ([[1, null, 'active'], [2, 12, 'inactive'], [3, 13, 'active'], [4, 14, 'active']] as [$id, $folder, $state]) {
			$org = new Org();
			$org->setId($id);
			$org->setFolderId($folder);
			$org->setState($state);
			$items[] = $org;
		}
		$orgs->method('findAllOrdered')->willReturn($items);
		$docs = $this->createMock(DocumentService::class);
		$docs->method('hasAnyTemplate')->willReturn(true);
		$seen = [];
		$docs->expects($this->exactly(2))->method('skeletonEnsure')->willReturnCallback(function ($id, $mode) use (&$seen) {
			$this->assertSame('apply', $mode);
			$seen[] = $id;
			if ($id === 3) {
				throw new \RuntimeException('test storage failure');
			}
			return ['created' => 1, 'skipped' => 0, 'failed' => 0, 'flagged' => 0, 'flagSkipped' => 0];
		});
		$this->runJob($settings, $docs, $orgs);
		$this->assertSame([3, 4], $seen);
	}

	private function runJob(SettingsService $settings, DocumentService $docs, OrgMapper $orgs): void
	{
		$job = new FolderSkeletonJob(
			$this->createMock(ITimeFactory::class), $orgs, $docs, $settings,
			$this->createMock(AuditService::class), $this->createMock(LoggerInterface::class),
		);
		(new \ReflectionMethod($job, 'run'))->invoke($job, null);
	}
}
