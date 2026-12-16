<?php

declare(strict_types=1);

namespace OCA\KanzleiCheck\Tests\Unit\Repair;

use OCA\KanzleiCheck\Repair\UninstallRevokeSyncShares;
use OCP\DB\IResult;
use OCP\DB\QueryBuilder\IExpressionBuilder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

final class UninstallRevokeSyncSharesTest extends TestCase
{
	private IDBConnection&MockObject $connection;
	private IShareManager&MockObject $shareManager;
	private IOutput&MockObject $output;

	protected function setUp(): void
	{
		parent::setUp();
		$this->connection = $this->createMock(IDBConnection::class);
		$this->shareManager = $this->createMock(IShareManager::class);
		$this->output = $this->createMock(IOutput::class);
	}

	private function stubShareIdQuery(array $idsByTable): void
	{
		$this->connection->method('tableExists')
			->willReturnCallback(static fn (string $t): bool => isset($idsByTable[$t]));
		$expr = $this->createMock(IExpressionBuilder::class);
		$expr->method('isNotNull')->willReturn('share_id IS NOT NULL');
		$expr->method('eq')->willReturn('id = :dcValue1');
		$this->connection->method('getQueryBuilder')->willReturnCallback(
			function () use ($expr, $idsByTable): IQueryBuilder {
				$result = $this->createMock(IResult::class);
				$qb = $this->createMock(IQueryBuilder::class);
				$qb->method('select')->willReturnSelf();
				$qb->method('delete')->willReturnSelf();
				$qb->method('where')->willReturnSelf();
				$qb->method('expr')->willReturn($expr);
				$qb->method('createNamedParameter')->willReturnArgument(0);
				$qb->method('from')->willReturnCallback(function (string $table) use ($result, $idsByTable, $qb) {
					$rows = array_map(static fn ($id) => ['share_id' => $id], $idsByTable[$table]);
					$result->method('fetch')->willReturnCallback(
						static function () use (&$rows) {
							$row = array_shift($rows);
							return $row === null ? false : $row;
						},
					);
					return $qb;
				});
				$qb->method('executeQuery')->willReturn($result);
				$qb->method('executeStatement')->willReturn(1);
				return $qb;
			},
		);
	}

	public function testDisablePathPreservesShares(): void
	{
		$this->output->expects(self::once())->method('info');
		$this->shareManager->expects(self::never())->method('deleteShare');
		$this->connection->expects(self::never())->method('getQueryBuilder');

		(new UninstallRevokeSyncShares($this->connection, $this->shareManager))->run($this->output);
	}

	public function testRevokesEveryTrackedShareFromBothTables(): void
	{
		$this->stubShareIdQuery([
			'kzc_sync' => ['11', '22'],
			'kzc_sync_wshare' => ['33', '22'], // dedupe: wshare may repeat a binding id
		]);
		$share = $this->createMock(IShare::class);
		$this->shareManager->expects(self::exactly(3))
			->method('getShareById')
			->willReturnCallback(function (string $id) use ($share) {
				self::assertContains($id, ['ocinternal:11', 'ocinternal:22', 'ocinternal:33']);
				return $share;
			});
		$this->shareManager->expects(self::exactly(3))->method('deleteShare')->with($share);

		$revoked = (new UninstallRevokeSyncShares($this->connection, $this->shareManager))
			->revokeBindingShares($this->output);
		self::assertSame(3, $revoked);
	}

	public function testManagerMissFallsBackToRowDelete(): void
	{
		$this->stubShareIdQuery(['kzc_sync' => ['41', '42']]);
		$share = $this->createMock(IShare::class);
		$this->shareManager->method('getShareById')->willReturnCallback(
			static fn (string $id) => $id === 'ocinternal:41' ? throw new \RuntimeException('gone') : $share,
		);
		$this->shareManager->expects(self::once())->method('deleteShare')->with($share);

		$revoked = (new UninstallRevokeSyncShares($this->connection, $this->shareManager))
			->revokeBindingShares($this->output);
		// one manager delete + one row-level fallback = 2 shares removed
		self::assertSame(2, $revoked);
	}

	public function testMissingTablesYieldZero(): void
	{
		$this->connection->method('tableExists')->willReturn(false);
		$this->connection->expects(self::never())->method('getQueryBuilder');
		$this->shareManager->expects(self::never())->method('getShareById');

		$revoked = (new UninstallRevokeSyncShares($this->connection, $this->shareManager))
			->revokeBindingShares($this->output);
		self::assertSame(0, $revoked);
	}
}
