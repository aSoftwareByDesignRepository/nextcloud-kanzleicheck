<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_tseries`` — recurring task series (TW-02): spawns dated task
 * instances; UNIQUE(org_id,title) + kzc_task UNIQUE(series_id,
 * occurrence_date) make materialization exactly-once.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method int getOrgId()
 * @method void setOrgId(int $orgId)
 * @method string getTitle()
 * @method void setTitle(string $title)
 * @method ?string getNote()
 * @method void setNote(?string $note)
 * @method string getPriority()
 * @method void setPriority(string $priority)
 * @method ?string getAssignee()
 * @method void setAssignee(?string $assignee)
 * @method string getPortalVisibility()
 * @method void setPortalVisibility(string $portalVisibility)
 * @method string getRule()
 * @method void setRule(string $rule)
 * @method ?int getDueOffsetDays()
 * @method void setDueOffsetDays(?int $dueOffsetDays)
 * @method ?\DateTimeImmutable getNextRun()
 * @method void setNextRun(?\DateTimeImmutable $nextRun)
 * @method string getEndKind()
 * @method void setEndKind(string $endKind)
 * @method ?string getEndValue()
 * @method void setEndValue(?string $endValue)
 * @method int getSpawnedCount()
 * @method void setSpawnedCount(int $spawnedCount)
 * @method ?string getChecklist()
 * @method void setChecklist(?string $checklist)
 * @method bool getEnabled()
 * @method void setEnabled(bool $enabled)
 * @method string getCreatedBy()
 * @method void setCreatedBy(string $createdBy)
 * @method int getRevision()
 * @method void setRevision(int $revision)
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 * @method \DateTimeImmutable getUpdatedAt()
 * @method void setUpdatedAt(\DateTimeImmutable $updatedAt)
 */
class TaskSeries extends Entity
{
	protected $orgId;
	protected $title;
	protected $note;
	protected $priority;
	protected $assignee;
	protected $portalVisibility;
	protected $rule;
	protected $dueOffsetDays;
	protected $nextRun;
	protected $endKind;
	protected $endValue;
	protected $spawnedCount;
	protected $checklist;
	protected $enabled;
	protected $createdBy;
	protected $revision;
	protected $createdAt;
	protected $updatedAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('orgId', 'integer');
		$this->addType('title', 'string');
		$this->addType('note', 'string');
		$this->addType('priority', 'string');
		$this->addType('assignee', 'string');
		$this->addType('portalVisibility', 'string');
		$this->addType('rule', 'string');
		$this->addType('dueOffsetDays', 'integer');
		$this->addType('nextRun', 'datetime_immutable');
		$this->addType('endKind', 'string');
		$this->addType('endValue', 'string');
		$this->addType('spawnedCount', 'integer');
		$this->addType('checklist', 'string');
		$this->addType('enabled', 'boolean');
		$this->addType('createdBy', 'string');
		$this->addType('revision', 'integer');
		$this->addType('createdAt', 'datetime_immutable');
		$this->addType('updatedAt', 'datetime_immutable');
	}
}
