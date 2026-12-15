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

/** @template-extends QBMapper<RuleFire> */
class RuleFireMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_rulefire', RuleFire::class);
	}

	public function countForOrgOnDay(int $orgId, \DateTimeInterface $day) : int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('f.id'))->from($this->getTableName(), 'f')
			->innerJoin('f', 'kzc_trule', 'r', 'r.id = f.rule_id')
			->where($qb->expr()->eq('f.fire_day', $qb->createNamedParameter($day, 'date')))
			->andWhere($qb->expr()->eq('r.org_id', $qb->createNamedParameter($orgId)));
		return (int)$qb->executeQuery()->fetchOne();
	}

	public function countOnDay(\DateTimeInterface $day) : int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('*'))->from($this->getTableName())
			->where($qb->expr()->eq('fire_day', $qb->createNamedParameter($day, 'date')));
		return (int)$qb->executeQuery()->fetchOne();
	}

	/** checklist_done re-arm: drop today's fire rows for that trigger's rules on the task. */
	public function deleteForTaskOnDay(int $taskId, \DateTimeInterface $day, string $trigger) : void
	{
		// two-step (portable): rule ids of this trigger, then delete their fires
		$sel = $this->db->getQueryBuilder();
		$sel->select('id')->from('kzc_trule')
			->where($sel->expr()->eq('trigger', $sel->createNamedParameter($trigger)));
		$ruleIds = array_map('intval', $sel->executeQuery()->fetchAll(\PDO::FETCH_COLUMN) ?: []);
		if ($ruleIds === []) {
			return;
		}
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->getTableName())
			->where($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)))
			->andWhere($qb->expr()->eq('fire_day', $qb->createNamedParameter($day, 'date')))
			->andWhere($qb->expr()->in('rule_id', $qb->createNamedParameter($ruleIds, \OCP\DB\QueryBuilder\IQueryBuilder::PARAM_INT_ARRAY)));
		$qb->executeStatement();
	}

	public function findDedupe(int $ruleId, int $taskId, \DateTimeInterface $day, int $actionIdx) : ?RuleFire
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('rule_id', $qb->createNamedParameter($ruleId)))
			->andWhere($qb->expr()->eq('task_id', $qb->createNamedParameter($taskId)))
			->andWhere($qb->expr()->eq('fire_day', $qb->createNamedParameter($day, 'date')))
			->andWhere($qb->expr()->eq('action_idx', $qb->createNamedParameter($actionIdx)));
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

}
