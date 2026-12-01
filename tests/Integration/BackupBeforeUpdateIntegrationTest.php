<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Integration;

use OCA\KanzleiCheck\Repair\BackupBeforeUpdate;
use OCA\KanzleiCheck\Tests\Support\UpgradeBackupStateGuard;
use OCP\Migration\IOutput;
use Test\TestCase;

// Standalone phpunit (app vendor autoload, no NC server): Test\TestCase does
// not exist and the class declaration itself would fatal the whole suite —
// alias it to PHPUnit's TestCase so the file loads, then setUp skips cleanly.
if (!class_exists(\Test\TestCase::class)) {
	class_alias(\PHPUnit\Framework\TestCase::class, \Test\TestCase::class);
}

final class BackupBeforeUpdateIntegrationTest extends TestCase
{
	private UpgradeBackupStateGuard $backupStateGuard;

	protected function setUp(): void
	{
		if (!class_exists(\OC\Server::class)) {
			self::markTestSkipped('Requires the Nextcloud server test environment (Test\TestCase + \OCP\Server).');
		}
		parent::setUp();
		$this->backupStateGuard = new UpgradeBackupStateGuard();
		$this->backupStateGuard->setUp();
	}

	protected function tearDown(): void
	{
		$this->backupStateGuard->tearDown();
		parent::tearDown();
	}

	public function testPreMigrationRepairStepRunsInContainer(): void
	{
		/** @var BackupBeforeUpdate $step */
		$step = \OCP\Server::get(BackupBeforeUpdate::class);
		$output = $this->createMock(IOutput::class);
		$output->expects(self::atLeastOnce())->method('info');

		$step->run($output);
		$this->addToAssertionCount(1);
	}
}
