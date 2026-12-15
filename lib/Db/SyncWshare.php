<?php

declare(strict_types=1);

/*
 * SPDX-FileCopyrightText: 2026 Alexander Mäule <info@software-by-design.de>
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

namespace OCA\KanzleiCheck\Db;

use OCP\AppFramework\Db\Entity;

/**
 * ``kzc_sync_wshare`` — managed rw subshares created per flag row per ro
 * binding (FM-09). Only tracked subshares are ever deleted; manual shares
 * staff create in Files are never touched.
 *
 * @method int getId()
 * @method void setId(int $id)
 * @method int getBindingId()
 * @method void setBindingId(int $bindingId)
 * @method int getNodeId()
 * @method void setNodeId(int $nodeId)
 * @method string getShareId()
 * @method void setShareId(string $shareId)
 *
 * @method \DateTimeImmutable getCreatedAt()
 * @method void setCreatedAt(\DateTimeImmutable $createdAt)
 */
class SyncWshare extends Entity
{
	protected $bindingId;
	protected $nodeId;
	protected $shareId;
	protected $createdAt;

	public function __construct()
	{
		$this->addType('id', 'integer');
		$this->addType('bindingId', 'integer');
		$this->addType('nodeId', 'integer');
		$this->addType('shareId', 'string');
		$this->addType('createdAt', 'datetime_immutable');
	}
}
