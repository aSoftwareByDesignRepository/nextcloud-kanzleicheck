<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\IDBConnection;

/** `kzc_req_file` — uploads attached to request items. */
class ReqFileMapper
{
	public const TABLE = 'kzc_req_file';

	public function __construct(private readonly IDBConnection $db)
	{
	}

	public function attach(int $itemId, int $uploadId): void
	{
		$qb = $this->db->getQueryBuilder();
		$qb->insert(self::TABLE)->values([
			'item_id' => $qb->createNamedParameter($itemId),
			'upload_id' => $qb->createNamedParameter($uploadId),
		]);
		try {
			$qb->executeStatement();
		} catch (\Throwable $e) {
			// already attached — idempotent, but log so unexpected failures stay observable
			\OCP\Server::get(\Psr\Log\LoggerInterface::class)->info('kanzleicheck req-file attach skipped', ['item' => $itemId, 'upload' => $uploadId, 'e' => $e->getMessage()]);
			return;
		}
	}

	/** Attached upload ids per item: [item_id => list<int>] */
	public function uploadIdsForItems(array $itemIds): array
	{
		if ($itemIds === []) {
			return [];
		}
		$out = [];
		// NC rejects >1000-expression IN lists for Oracle portability — chunk.
		foreach (array_chunk(array_map('intval', $itemIds), 1000) as $chunk) {
			$qb = $this->db->getQueryBuilder();
			$qb->select('item_id', 'upload_id')->from(self::TABLE)
				->where($qb->expr()->in('item_id', $qb->createNamedParameter($chunk, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT_ARRAY)));
			foreach ($qb->executeQuery()->fetchAll() ?: [] as $row) {
				$out[(int)$row['item_id']][] = (int)$row['upload_id'];
			}
		}
		return $out;
	}

	/** @return list<int> */
	public function uploadIdsForItem(int $itemId): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('upload_id')->from(self::TABLE)
			->where($qb->expr()->eq('item_id', $qb->createNamedParameter($itemId)));
		return array_map('intval', $qb->executeQuery()->fetchAll(\PDO::FETCH_COLUMN) ?: []);
	}
}
