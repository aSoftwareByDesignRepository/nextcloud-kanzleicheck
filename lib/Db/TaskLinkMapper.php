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

/** @template-extends QBMapper<TaskLink> */
class TaskLinkMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_tlink', TaskLink::class);
	}

	/** @return list<TaskLink> */
	public function findByTask(int $taskId) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)));
		return $this->findEntities($qb);
	}

	public function findByTaskAndNode(int $taskId, int $nodeId) : ?TaskLink
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)))
			->andWhere($qb->expr()->eq('node_id', $qb->createNamedParameter($nodeId)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/** @return list<TaskLink> */
	public function findAllLinks() : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName());
		return $this->findEntities($qb);
	}

	/** @return list<TaskLink> */
	public function findByNode(int $nodeId) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('node_id', $qb->createNamedParameter($nodeId)));
		return $this->findEntities($qb);
	}

}
