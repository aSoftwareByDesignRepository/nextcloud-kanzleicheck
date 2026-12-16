<?php

declare(strict_types=1);

/**
 * SPDX-FileCopyrightText: 2026 Software by Design
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * Revokes every sync share this app tracks BEFORE UninstallDropTables runs
 * (nc-user-binding spec US-S11 AC-1 / GAC-7): binding root shares
 * (kzc_sync.share_id) and managed writable-subfolder subshares
 * (kzc_sync_wshare.share_id). Must stay the first <uninstall> repair step in
 * info.xml — after the table drop the tracking rows are gone and the
 * oc_share rows would dangle.
 */
namespace OCA\KanzleiCheck\Repair;

use OCA\KanzleiCheck\Support\SyncShareRef;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\IRepairStep;
use OCP\Share\IManager as IShareManager;

class UninstallRevokeSyncShares implements IRepairStep
{
	public const APP_ID = 'kanzleicheck';

	/** Tables whose share_id column tracks app-created oc_share rows. */
	private const SHARE_TABLES = ['kzc_sync', 'kzc_sync_wshare'];

	public function __construct(
		private readonly IDBConnection $connection,
		private readonly IShareManager $shareManager,
	) {
	}

	public function getName(): string
	{
		return 'Revoke kanzleicheck sync binding shares before table drop on uninstall';
	}

	public function run(IOutput $output): void
	{
		if (UninstallRepairFlow::isRemovalContext()) {
			$this->revokeBindingShares($output);
			return;
		}

		// Disable path (manual or auto during server upgrade): data is
		// preserved, so the shares must stay live for a re-enabled app.
		$output->info('kanzleicheck: preserving sync shares on disable.');
	}

	/**
	 * Delete every share the app tracks — idempotent; a share already removed
	 * out-of-band is counted and skipped (uninstall must never abort on it).
	 * Public so the integration suite can exercise the removal logic without
	 * running a destructive `occ app:remove` mid-suite (GAC-7 proof method).
	 */
	public function revokeBindingShares(IOutput $output): int
	{
		$revoked = 0;
		$rowDeleted = 0;
		$alreadyGone = 0;
		foreach ($this->trackedShareIds() as $shareId) {
			try {
				$this->shareManager->deleteShare(
					$this->shareManager->getShareById(SyncShareRef::fullId($shareId)),
				);
				$revoked++;
			} catch (\Throwable) {
				// Manager cannot resolve it (already gone, provider
				// unavailable, share owner deleted first) — delete the
				// tracked row directly so removal still ends with zero
				// dangling oc_share rows. App shares never carry the
				// reshare bit, so no child rows can exist.
				if ($this->dropShareRow($shareId) > 0) {
					$rowDeleted++;
				} else {
					$alreadyGone++;
				}
			}
		}
		$output->info(sprintf(
			'kanzleicheck: revoked %d sync share(s) before table drop (%d row-level, %d already gone).',
			$revoked,
			$rowDeleted,
			$alreadyGone,
		));
		return $revoked + $rowDeleted;
	}

	/** Last-resort delete of the tracked oc_share row. */
	private function dropShareRow(string $shareId): int
	{
		if (!ctype_digit($shareId)) {
			return 0;
		}
		$qb = $this->connection->getQueryBuilder();
		$qb->delete('share')
			->where($qb->expr()->eq('id', $qb->createNamedParameter((int)$shareId)));
		return $qb->executeStatement();
	}

	/** @return list<string> */
	private function trackedShareIds(): array
	{
		$ids = [];
		foreach (self::SHARE_TABLES as $table) {
			if (!$this->connection->tableExists($table)) {
				continue;
			}
			$qb = $this->connection->getQueryBuilder();
			$qb->select('share_id')
				->from($table)
				->where($qb->expr()->isNotNull('share_id'));
			$result = $qb->executeQuery();
			while ($row = $result->fetch()) {
				$ids[] = (string)$row['share_id'];
			}
			$result->closeCursor();
		}
		return array_values(array_unique($ids));
	}
}
