<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_tlink`` — task↔file link (TW-06): node identity, never path.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method int getTaskId()
 * @method void setTaskId(int $taskId)
 * @method int getNodeId()
 * @method void setNodeId(int $nodeId)
 * @method string getAddedBy()
 * @method void setAddedBy(string $addedBy)
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 */
class TaskLink extends Entity
{
	protected $taskId;
	protected $nodeId;
	protected $addedBy;
	protected $createdAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('taskId', 'integer');
		$this->addType('nodeId', 'integer');
		$this->addType('addedBy', 'string');
		$this->addType('createdAt', 'datetime_immutable');
	}
}
