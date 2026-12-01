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

/** @template-extends QBMapper<PortalForm> */
class PortalFormMapper extends QBMapper
{
	public function __construct(IDBConnection $db)
	{
		parent::__construct($db, 'kzc_form', PortalForm::class);
	}

	public function find(int $id): ?PortalForm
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

	public function findForUpdate(int $id): ?PortalForm
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id)))
			->forUpdate();
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/** @return list<PortalForm> */
	/**
	 * @param 'ASC'|'DESC' $dir
	 * @return list<PortalForm>
	 */
	public function findAllOrdered(string $orderCol = 'id', string $dir = 'ASC'): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())->orderBy($orderCol, $dir);
		return $this->findEntities($qb);
	}

	/** The one open questionnaire for this org+template — the dedupe key for
	 *  sendForm idempotency. Call under the org row lock so the check cannot
	 *  race a concurrent send. */
	public function findOpen(int $orgId, int $tplId): ?PortalForm
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->andWhere($qb->expr()->eq('tpl_id', $qb->createNamedParameter($tplId)))
			->andWhere($qb->expr()->eq('state', $qb->createNamedParameter('open')))
			->setMaxResults(1);
		try {
			return $this->findEntity($qb);
		} catch (DoesNotExistException) {
			return null;
		}
	}

	/** @return list<PortalForm> */
	public function findByOrg(int $orgId, string $state = '', int $limit = 200, int $offset = 0): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)))
			->orderBy('id', 'DESC')
			->setMaxResults(max(1, $limit))
			->setFirstResult(max(0, $offset));
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('state', $qb->createNamedParameter($state)));
		}
		return $this->findEntities($qb);
	}

	/** Cross-org page of sent questionnaires, newest first — the staff list.
	 *  One direct query; callers fetch limit+1 rows for a cheap hasMore flag.
	 *  @return list<PortalForm> */
	public function findAll(string $state = '', int $limit = 200, int $offset = 0): array
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->getTableName())
			->orderBy('id', 'DESC')
			->setMaxResults(max(1, $limit))
			->setFirstResult(max(0, $offset));
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('state', $qb->createNamedParameter($state)));
		}
		return $this->findEntities($qb);
	}

	/** Total row count behind a findByOrg/findAll page — feeds the §3.11
	 *  pager's "Total n" + page count. */
	public function count(?int $orgId = null, string $state = ''): int
	{
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count('id'))->from($this->getTableName());
		if ($orgId !== null) {
			$qb->where($qb->expr()->eq('org_id', $qb->createNamedParameter($orgId)));
		}
		if ($state !== '') {
			$qb->andWhere($qb->expr()->eq('state', $qb->createNamedParameter($state)));
		}
		return (int)$qb->executeQuery()->fetchOne();
	}
}
