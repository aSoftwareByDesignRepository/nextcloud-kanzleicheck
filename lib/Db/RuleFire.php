<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_rulefire`` — idempotency ledger (TW-04): UNIQUE(rule_id,task_id,fire_day,action_idx); a row exists = action already ran for that task on that day.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method int getRuleId()
 * @method void setRuleId(int $ruleId)
 * @method int getTaskId()
 * @method void setTaskId(int $taskId)
 * @method \DateTimeImmutable getFireDay()
 * @method void setFireDay(\DateTimeImmutable $fireDay)
 * @method int getActionIdx()
 * @method void setActionIdx(int $actionIdx)
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 */
class RuleFire extends Entity
{
	protected $ruleId;
	protected $taskId;
	protected $fireDay;
	protected $actionIdx;
	protected $createdAt;

	public function __construct()
	{
		$this->addType('ruleId', 'integer');
		$this->addType('taskId', 'integer');
		$this->addType('fireDay', 'date');
		$this->addType('actionIdx', 'integer');
		$this->addType('createdAt', 'datetime');
		$this->addType('id', 'integer');
	}
}

