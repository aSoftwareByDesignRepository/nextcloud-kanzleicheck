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

/** @template-extends QBMapper<TaskTemplate> */
class TaskTemplateMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_ttpl', TaskTemplate::class);
	}

	/** @return list<TaskTemplate> */
	public function findForOrg(int $orgId) : array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->orWhere($qb->expr()->andX(
				$qb->expr()->isNull('org_id'),
				// global row hidden when an org shadow row points at it
				'id NOT IN (SELECT shadow_of FROM ' . '*PREFIX*' . 'kzc_ttpl WHERE org_id = ' . (int)$orgId . ' AND shadow_of IS NOT NULL)'
			))
			->orderBy('title', 'ASC');
		return $this->findEntities($qb);
	}

	public function find(int $id) : ?TaskTemplate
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
