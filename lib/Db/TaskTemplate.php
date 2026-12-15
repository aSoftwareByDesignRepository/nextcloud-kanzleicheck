<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_ttpl`` — task/checklist template (TW-03): org_id NULL = global
 * preset; kind task|checklist; builtin rows ship with the app.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method ?int getOrgId()
 * @method void setOrgId(?int $orgId)
 * @method ?int getShadowOf()
 * @method void setShadowOf(?int $shadowOf)
 * @method string getKind()
 * @method void setKind(string $kind)
 * @method string getTitle()
 * @method void setTitle(string $title)
 * @method ?string getFields()
 * @method void setFields(?string $fields)
 * @method ?string getChecklist()
 * @method void setChecklist(?string $checklist)
 * @method bool getBuiltin()
 * @method void setBuiltin(bool $builtin)
 * @method bool getEnabled()
 * @method void setEnabled(bool $enabled)
 * @method int getRevision()
 * @method void setRevision(int $revision)
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 */
class TaskTemplate extends Entity
{
	protected $orgId;
	protected $shadowOf;
	protected $kind;
	protected $title;
	protected $fields;
	protected $checklist;
	protected $builtin;
	protected $enabled;
	protected $revision;
	protected $createdAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('orgId', 'integer');
		$this->addType('shadowOf', 'integer');
		$this->addType('kind', 'string');
		$this->addType('title', 'string');
		$this->addType('fields', 'string');
		$this->addType('checklist', 'string');
		$this->addType('builtin', 'boolean');
		$this->addType('enabled', 'boolean');
		$this->addType('revision', 'integer');
		$this->addType('createdAt', 'datetime_immutable');
	}
}
