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

/** @template-extends QBMapper<TaskRule> */
class TaskRuleMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_trule', TaskRule::class);
	}

	/** @return list<TaskRule> */
	public function findForOrg(int $orgId) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->orWhere($qb->expr()->isNull('org_id'))
			->orderBy('id', 'ASC');
		return $this->findEntities($qb);
	}

	/** Enabled rules for one trigger, org + global. @return list<TaskRule> */
	public function findEnabledForOrg(int $orgId, string $trigger) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('enabled', $qb->createNamedParameter(true, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_BOOL)))
			->andWhere($qb->expr()->eq('trigger', $qb->createNamedParameter($trigger)))
			->andWhere($qb->expr()->orX(
				$qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)),
				$qb->expr()->isNull('org_id')));
		return $this->findEntities($qb);
	}

	/** Enabled rules for one trigger across all orgs (job sweeps). @return list<TaskRule> */
	public function findEnabledForTrigger(string $trigger) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('enabled', $qb->createNamedParameter(true, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_BOOL)))
			->andWhere($qb->expr()->eq('trigger', $qb->createNamedParameter($trigger)));
		return $this->findEntities($qb);
	}

	public function find(int $id) : ?TaskRule
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

}
