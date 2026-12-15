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

/** @template-extends QBMapper<TaskCheck> */
class TaskCheckMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_tcheck', TaskCheck::class);
	}

	/** @return list<TaskCheck> */
	public function findByTask(int $taskId) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)))
			->orderBy('pos', 'ASC');
		return $this->findEntities($qb);
	}

	public function findByTaskAndPos(int $taskId, int $pos) : ?TaskCheck
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)))
			->andWhere($qb->expr()->eq('pos', $qb->createNamedParameter($pos)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	public function countOpenByTask(int $taskId) : int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)))
			->andWhere($qb->expr()->eq('done', $qb->createNamedParameter(false, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_BOOL)));
		return (int)$qb->executeQuery()->fetchOne();
	}

}
