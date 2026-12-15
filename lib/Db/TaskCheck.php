<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_tcheck`` — one checklist item of a task (TW-03); UNIQUE(task_id,pos)
 * makes template applies idempotent.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method int getTaskId()
 * @method void setTaskId(int $taskId)
 * @method int getPos()
 * @method void setPos(int $pos)
 * @method string getText()
 * @method void setText(string $text)
 * @method bool getDone()
 * @method void setDone(bool $done)
 * @method ?string getDoneBy()
 * @method void setDoneBy(?string $doneBy)
 * @method ?\DateTimeImmutable getDoneAt()
 * @method void setDoneAt(?\DateTimeImmutable $doneAt)
 */
class TaskCheck extends Entity
{
	protected $taskId;
	protected $pos;
	protected $text;
	protected $done;
	protected $doneBy;
	protected $doneAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('taskId', 'integer');
		$this->addType('pos', 'integer');
		$this->addType('text', 'string');
		$this->addType('done', 'boolean');
		$this->addType('doneBy', 'string');
		$this->addType('doneAt', 'datetime_immutable');
	}
}
