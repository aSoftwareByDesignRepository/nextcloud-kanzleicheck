<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\QBMapper;
use OCP\IDBConnection;

/** @template-extends QBMapper<SyncWshare> */
class SyncWshareMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_sync_wshare', SyncWshare::class);
	}

	/** @return list<SyncWshare> */
	public function findByBinding(int $bindingId): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('binding_id', $qb->createNamedParameter($bindingId)));
		return $this->findEntities($qb);
	}

	public function findByBindingAndNode(int $bindingId, int $nodeId): ?SyncWshare
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('binding_id', $qb->createNamedParameter($bindingId)))
			->andWhere($qb->expr()->eq('node_id', $qb->createNamedParameter($nodeId)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/** @return list<SyncWshare> */
	public function findByNode(int $nodeId): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('node_id', $qb->createNamedParameter($nodeId)));
		return $this->findEntities($qb);
	}

	public function deleteByBindingAndNode(int $bindingId, int $nodeId): void
	{
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->eq('binding_id', $qb->createNamedParameter($bindingId)))
			->andWhere($qb->expr()->eq('node_id', $qb->createNamedParameter($nodeId)));
		$qb->executeStatement();
	}
}
