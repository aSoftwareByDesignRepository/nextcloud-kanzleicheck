<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_org_wfold`` — per-org client-writable folder flag (FM-09). Flag
 * identity is the NC node id: renames/moves keep it, copies never inherit
 * it (fail closed). `path` is a display/prune hint only, never enforcement.
 * origin: 'manual' (staff endpoint) | 'template' (FM-10 ensure).
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method int getOrgId()
 * @method void setOrgId(int $orgId)
 * @method int getNodeId()
 * @method void setNodeId(int $nodeId)
 * @method string getPath()
 * @method void setPath(string $path)
 * @method string getOrigin()
 * @method void setOrigin(string $origin)
 * @method string getCreatedBy()
 * @method void setCreatedBy(string $createdBy)
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 */
class OrgWfold extends Entity
{
	protected $orgId;
	protected $nodeId;
	protected $path;
	protected $origin;
	protected $createdBy;
	protected $createdAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('orgId', 'integer');
		$this->addType('nodeId', 'integer');
		$this->addType('path', 'string');
		$this->addType('origin', 'string');
		$this->addType('createdBy', 'string');
		$this->addType('createdAt', 'datetime_immutable');
	}
}
