<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_trule`` — bounded automation rule (TW-04): org_id NULL = global
 * (App-Admin only); trigger status_enter|task_created|due_within|
 * checklist_done; actions = ordered JSON list, ≤10 per firing.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method ?int getOrgId()
 * @method void setOrgId(?int $orgId)
 * @method bool getEnabled()
 * @method void setEnabled(bool $enabled)
 * @method string getTrigger()
 * @method void setTrigger(string $trigger)
 * @method ?string getTparams()
 * @method void setTparams(?string $tparams)
 * @method string getActions()
 * @method void setActions(string $actions)
 * @method string getCreatedBy()
 * @method void setCreatedBy(string $createdBy)
 * @method int getRevision()
 * @method void setRevision(int $revision)
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 */
class TaskRule extends Entity
{
	protected $orgId;
	protected $enabled;
	protected $trigger;
	protected $tparams;
	protected $actions;
	protected $createdBy;
	protected $revision;
	protected $createdAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('orgId', 'integer');
		$this->addType('enabled', 'boolean');
		$this->addType('trigger', 'string');
		$this->addType('tparams', 'string');
		$this->addType('actions', 'string');
		$this->addType('createdBy', 'string');
		$this->addType('revision', 'integer');
		$this->addType('createdAt', 'datetime_immutable');
	}
}
